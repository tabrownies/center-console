use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use jsonwebtoken::{decode, DecodingKey, Validation};
use rand::Rng;
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{mpsc, RwLock};
use tower_http::cors::CorsLayer;
use tracing::{info, warn};

const DEFAULT_ROOM_CODE_LENGTH: usize = 6;
const MINIMUM_ROOM_CODE_LENGTH: usize = 5;
const MAXIMUM_ROOM_CODE_LENGTH: usize = 6;
const ROOM_CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAXIMUM_PLAYERS_PER_ROOM: usize = 32;
const MAXIMUM_MESSAGE_BYTES: usize = 262_144;
const MAXIMUM_MESSAGES_PER_SECOND: u32 = 60;
const HOST_RECONNECT_GRACE_SECONDS: u64 = 60;
const IDLE_ROOM_TIMEOUT_SECONDS: u64 = 1_800;

type OutboundSender = mpsc::UnboundedSender<Message>;

#[derive(Debug, Deserialize)]
struct ProTokenClaims {
    sub: String,
    pro_active: bool,
    exp: usize,
}

#[derive(Debug, Deserialize)]
struct HostQueryParameters {
    token: Option<String>,
    #[serde(rename = "roomCode")]
    room_code: Option<String>,
}

#[derive(Debug, Deserialize)]
struct PlayerQueryParameters {
    #[serde(rename = "roomCode")]
    room_code: Option<String>,
    room: Option<String>,
    id: String,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum HostEnvelope {
    ToPlayer {
        #[serde(rename = "playerId")]
        player_id: String,
        payload: String,
    },
    BroadcastPlayers {
        payload: String,
    },
    DisconnectPlayer {
        #[serde(rename = "playerId")]
        player_id: String,
    },
    SetActiveGame {
        #[serde(rename = "gameId")]
        game_id: Option<String>,
        #[serde(rename = "bundleBaseUrl")]
        bundle_base_url: Option<String>,
    },
    CloseRoom {
        reason: Option<String>,
    },
}

struct ConnectedPlayer {
    connection_id: u64,
    sender: OutboundSender,
}

struct RoomState {
    owner_user_id: String,
    host_connection_id: u64,
    host_sender: Option<OutboundSender>,
    host_disconnected_at: Option<Instant>,
    players: HashMap<String, ConnectedPlayer>,
    active_game_id: Option<String>,
    bundle_base_url: Option<String>,
    last_activity: Instant,
}

struct RelayState {
    jwt_secret: String,
    allow_dev_tokens: bool,
    rooms: RwLock<HashMap<String, RoomState>>,
    user_rooms: RwLock<HashMap<String, String>>,
    connection_sequence: std::sync::atomic::AtomicU64,
}

impl RelayState {
    fn next_connection_id(&self) -> u64 {
        self.connection_sequence
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed)
            + 1
    }
}

fn is_valid_room_code(code: &str) -> bool {
    let length = code.len();
    if !(MINIMUM_ROOM_CODE_LENGTH..=MAXIMUM_ROOM_CODE_LENGTH).contains(&length) {
        return false;
    }
    code.bytes().all(|byte| ROOM_CODE_ALPHABET.contains(&byte))
}

fn normalize_room_code(raw: &str) -> String {
    raw.trim().to_ascii_uppercase()
}

fn generate_unique_room_code(existing_rooms: &HashMap<String, RoomState>) -> String {
    let mut rng = rand::thread_rng();
    loop {
        let code: String = (0..DEFAULT_ROOM_CODE_LENGTH)
            .map(|_| {
                let index = rng.gen_range(0..ROOM_CODE_ALPHABET.len());
                ROOM_CODE_ALPHABET[index] as char
            })
            .collect();
        if !existing_rooms.contains_key(&code) {
            return code;
        }
    }
}

fn verify_host_token(state: &RelayState, token: Option<&str>) -> Result<String, String> {
    let token_value = token.unwrap_or("").trim();
    if token_value.is_empty() {
        return Err("Missing Pro session token".to_string());
    }

    if state.allow_dev_tokens {
        if token_value == "dev" {
            return Ok("dev_host".to_string());
        }
        if let Some(dev_user_id) = token_value.strip_prefix("dev:") {
            let trimmed = dev_user_id.trim();
            if !trimmed.is_empty() {
                return Ok(format!("dev_{trimmed}"));
            }
        }
    }

    if state.jwt_secret.is_empty() {
        return Err("Relay JWT secret is not configured".to_string());
    }

    let decoded = decode::<ProTokenClaims>(
        token_value,
        &DecodingKey::from_secret(state.jwt_secret.as_bytes()),
        &Validation::default(),
    )
    .map_err(|error| format!("Invalid or expired Pro session token ({:?})", error.kind()))?;

    let now_seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as usize;

    if decoded.claims.exp <= now_seconds {
        return Err("Pro session token expired".to_string());
    }
    if !decoded.claims.pro_active {
        return Err("Active Pro subscription required".to_string());
    }

    Ok(decoded.claims.sub)
}

fn send_json(sender: &OutboundSender, value: serde_json::Value) {
    let _ = sender.send(Message::Text(value.to_string()));
}

async fn health_handler(State(state): State<Arc<RelayState>>) -> impl IntoResponse {
    let rooms = state.rooms.read().await;
    let total_players: usize = rooms.values().map(|room| room.players.len()).sum();
    Json(json!({
        "status": "ok",
        "service": "centerconsole-relay",
        "activeRooms": rooms.len(),
        "connectedPlayers": total_players
    }))
}

async fn host_websocket_handler(
    ws: WebSocketUpgrade,
    Query(parameters): Query<HostQueryParameters>,
    State(state): State<Arc<RelayState>>,
) -> impl IntoResponse {
    let owner_user_id = match verify_host_token(&state, parameters.token.as_deref()) {
        Ok(user_id) => user_id,
        Err(message) => {
            warn!("Rejected host relay connection: {message}");
            return (StatusCode::UNAUTHORIZED, message).into_response();
        }
    };

    let requested_room_code = parameters
        .room_code
        .as_deref()
        .map(normalize_room_code)
        .filter(|code| is_valid_room_code(code));

    ws.max_message_size(MAXIMUM_MESSAGE_BYTES * 2)
        .on_upgrade(move |socket| {
            handle_host_socket(socket, state, owner_user_id, requested_room_code)
        })
        .into_response()
}

async fn player_websocket_handler(
    ws: WebSocketUpgrade,
    Query(parameters): Query<PlayerQueryParameters>,
    State(state): State<Arc<RelayState>>,
) -> impl IntoResponse {
    let raw_code = parameters
        .room_code
        .as_deref()
        .or(parameters.room.as_deref())
        .unwrap_or("");
    let room_code = normalize_room_code(raw_code);
    if !is_valid_room_code(&room_code) {
        return (StatusCode::BAD_REQUEST, "Invalid room code").into_response();
    }

    let player_id = parameters.id.trim().to_string();
    if player_id.is_empty() || player_id.len() > 64 {
        return (StatusCode::BAD_REQUEST, "Invalid player ID").into_response();
    }

    ws.max_message_size(MAXIMUM_MESSAGE_BYTES)
        .on_upgrade(move |socket| handle_player_socket(socket, state, room_code, player_id))
        .into_response()
}

async fn handle_host_socket(
    socket: WebSocket,
    state: Arc<RelayState>,
    owner_user_id: String,
    requested_room_code: Option<String>,
) {
    let (mut ws_sink, mut ws_stream) = socket.split();
    let (outbound_tx, mut outbound_rx) = mpsc::unbounded_channel::<Message>();
    let host_connection_id = state.next_connection_id();

    let writer_task = tokio::spawn(async move {
        while let Some(message) = outbound_rx.recv().await {
            if ws_sink.send(message).await.is_err() {
                break;
            }
        }
    });

    let (room_code, reattached) = {
        let mut rooms = state.rooms.write().await;
        let mut user_rooms = state.user_rooms.write().await;

        let mut reattached_code: Option<String> = None;
        if let Some(ref candidate_code) = requested_room_code {
            if let Some(existing_room) = rooms.get_mut(candidate_code) {
                if existing_room.owner_user_id == owner_user_id {
                    if let Some(previous_sender) = existing_room.host_sender.take() {
                        send_json(
                            &previous_sender,
                            json!({ "kind": "error", "message": "Replaced by a newer host connection" }),
                        );
                        let _ = previous_sender.send(Message::Close(None));
                    }
                    existing_room.host_connection_id = host_connection_id;
                    existing_room.host_sender = Some(outbound_tx.clone());
                    existing_room.host_disconnected_at = None;
                    existing_room.last_activity = Instant::now();
                    for player in existing_room.players.values() {
                        send_json(&player.sender, json!({ "kind": "host_reconnected" }));
                    }
                    reattached_code = Some(candidate_code.clone());
                }
            }
        }

        if let Some(code) = reattached_code {
            user_rooms.insert(owner_user_id.clone(), code.clone());
            (code, true)
        } else {
            // Enforce 1 active Pro room per account: close any previous room owned by this user
            if let Some(previous_code) = user_rooms.remove(&owner_user_id) {
                if let Some(previous_room) = rooms.remove(&previous_code) {
                    if let Some(previous_host) = previous_room.host_sender {
                        send_json(
                            &previous_host,
                            json!({ "kind": "room_closed", "reason": "host_started_new_room" }),
                        );
                        let _ = previous_host.send(Message::Close(None));
                    }
                    for player in previous_room.players.values() {
                        send_json(
                            &player.sender,
                            json!({ "kind": "room_closed", "reason": "host_started_new_room" }),
                        );
                        let _ = player.sender.send(Message::Close(None));
                    }
                }
            }

            let new_code = generate_unique_room_code(&rooms);
            rooms.insert(
                new_code.clone(),
                RoomState {
                    owner_user_id: owner_user_id.clone(),
                    host_connection_id,
                    host_sender: Some(outbound_tx.clone()),
                    host_disconnected_at: None,
                    players: HashMap::new(),
                    active_game_id: None,
                    bundle_base_url: None,
                    last_activity: Instant::now(),
                },
            );
            user_rooms.insert(owner_user_id.clone(), new_code.clone());
            (new_code, false)
        }
    };

    if reattached {
        info!("Host {owner_user_id} reattached to room {room_code}");
        send_json(
            &outbound_tx,
            json!({ "kind": "room_reattached", "roomCode": room_code }),
        );
        // Re-announce currently connected players so host SessionHub stays in sync
        let player_ids: Vec<String> = {
            let rooms = state.rooms.read().await;
            rooms
                .get(&room_code)
                .map(|room| room.players.keys().cloned().collect())
                .unwrap_or_default()
        };
        for player_id in player_ids {
            send_json(
                &outbound_tx,
                json!({ "kind": "player_connected", "playerId": player_id }),
            );
        }
    } else {
        info!("Created Pro room {room_code} for {owner_user_id}");
        send_json(
            &outbound_tx,
            json!({ "kind": "room_created", "roomCode": room_code }),
        );
    }

    while let Some(Ok(message)) = ws_stream.next().await {
        match message {
            Message::Text(text) => {
                if text.len() > MAXIMUM_MESSAGE_BYTES * 2 {
                    continue;
                }
                let envelope: HostEnvelope = match serde_json::from_str(&text) {
                    Ok(parsed) => parsed,
                    Err(_) => continue,
                };

                let mut rooms = state.rooms.write().await;
                let Some(room) = rooms.get_mut(&room_code) else {
                    break;
                };
                if room.host_connection_id != host_connection_id {
                    break;
                }
                room.last_activity = Instant::now();

                match envelope {
                    HostEnvelope::ToPlayer { player_id, payload } => {
                        if let Some(player) = room.players.get(&player_id) {
                            let _ = player.sender.send(Message::Text(payload));
                        }
                    }
                    HostEnvelope::BroadcastPlayers { payload } => {
                        for player in room.players.values() {
                            let _ = player.sender.send(Message::Text(payload.clone()));
                        }
                    }
                    HostEnvelope::DisconnectPlayer { player_id } => {
                        if let Some(player) = room.players.remove(&player_id) {
                            let _ = player.sender.send(Message::Close(None));
                        }
                    }
                    HostEnvelope::CloseRoom { reason } => {
                        let close_reason = reason.unwrap_or_else(|| "host_closed".to_string());
                        if let Some(removed_room) = rooms.remove(&room_code) {
                            let mut user_rooms = state.user_rooms.write().await;
                            if user_rooms.get(&owner_user_id) == Some(&room_code) {
                                user_rooms.remove(&owner_user_id);
                            }
                            for player in removed_room.players.values() {
                                send_json(
                                    &player.sender,
                                    json!({ "kind": "room_closed", "reason": close_reason }),
                                );
                                let _ = player.sender.send(Message::Close(None));
                            }
                            info!("Host closed room {room_code} ({close_reason})");
                        }
                        break;
                    }
                    HostEnvelope::SetActiveGame {
                        game_id,
                        bundle_base_url,
                    } => {
                        room.active_game_id = game_id.clone();
                        room.bundle_base_url = bundle_base_url.clone();
                        let switch_message = json!({
                            "kind": "game_switch",
                            "gameId": game_id,
                            "bundleBaseUrl": bundle_base_url,
                        });
                        for player in room.players.values() {
                            send_json(&player.sender, switch_message.clone());
                        }
                    }
                }
            }
            Message::Ping(payload) => {
                let _ = outbound_tx.send(Message::Pong(payload));
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    // Host disconnected: keep room alive for HOST_RECONNECT_GRACE_SECONDS
    let should_start_grace_timer = {
        let mut rooms = state.rooms.write().await;
        if let Some(room) = rooms.get_mut(&room_code) {
            if room.host_connection_id == host_connection_id {
                room.host_sender = None;
                room.host_disconnected_at = Some(Instant::now());
                for player in room.players.values() {
                    send_json(
                        &player.sender,
                        json!({
                            "kind": "host_reconnecting",
                            "graceSeconds": HOST_RECONNECT_GRACE_SECONDS,
                        }),
                    );
                }
                true
            } else {
                false
            }
        } else {
            false
        }
    };

    writer_task.abort();

    if should_start_grace_timer {
        info!(
            "Host disconnected from room {room_code}; starting {HOST_RECONNECT_GRACE_SECONDS}s reconnect grace window"
        );
        let state_clone = Arc::clone(&state);
        let grace_room_code = room_code.clone();
        let grace_owner_id = owner_user_id.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(HOST_RECONNECT_GRACE_SECONDS)).await;
            let mut rooms = state_clone.rooms.write().await;
            let mut user_rooms = state_clone.user_rooms.write().await;
            let should_remove = rooms.get(&grace_room_code).is_some_and(|room| {
                room.host_connection_id == host_connection_id
                    && room.host_sender.is_none()
                    && room.host_disconnected_at.is_some()
            });
            if should_remove {
                if let Some(removed_room) = rooms.remove(&grace_room_code) {
                    if user_rooms.get(&grace_owner_id) == Some(&grace_room_code) {
                        user_rooms.remove(&grace_owner_id);
                    }
                    for player in removed_room.players.values() {
                        send_json(
                            &player.sender,
                            json!({ "kind": "room_closed", "reason": "host_disconnected" }),
                        );
                        let _ = player.sender.send(Message::Close(None));
                    }
                    info!("Closed room {grace_room_code} after host reconnect grace expired");
                }
            }
        });
    }
}

async fn handle_player_socket(
    socket: WebSocket,
    state: Arc<RelayState>,
    room_code: String,
    player_id: String,
) {
    let (mut ws_sink, mut ws_stream) = socket.split();
    let (outbound_tx, mut outbound_rx) = mpsc::unbounded_channel::<Message>();
    let player_connection_id = state.next_connection_id();

    let writer_task = tokio::spawn(async move {
        while let Some(message) = outbound_rx.recv().await {
            if ws_sink.send(message).await.is_err() {
                break;
            }
        }
    });

    let join_result = {
        let mut rooms = state.rooms.write().await;
        match rooms.get_mut(&room_code) {
            None => Err("Room not found. Double-check the 6-character room code."),
            Some(room) => {
                let is_reconnecting = room.players.contains_key(&player_id);
                if !is_reconnecting && room.players.len() >= MAXIMUM_PLAYERS_PER_ROOM {
                    Err("This room is full.")
                } else {
                    if let Some(previous_player) = room.players.insert(
                        player_id.clone(),
                        ConnectedPlayer {
                            connection_id: player_connection_id,
                            sender: outbound_tx.clone(),
                        },
                    ) {
                        let _ = previous_player.sender.send(Message::Close(None));
                    }
                    room.last_activity = Instant::now();
                    if let Some(host_sender) = &room.host_sender {
                        send_json(
                            host_sender,
                            json!({
                                "kind": "player_connected",
                                "playerId": player_id,
                            }),
                        );
                    }
                    Ok((
                        room.active_game_id.clone(),
                        room.bundle_base_url.clone(),
                        room.host_sender.is_none(),
                    ))
                }
            }
        }
    };

    match join_result {
        Err(error_message) => {
            send_json(
                &outbound_tx,
                json!({ "kind": "error", "message": error_message }),
            );
            let _ = outbound_tx.send(Message::Close(None));
            tokio::time::sleep(Duration::from_millis(50)).await;
            writer_task.abort();
            return;
        }
        Ok((active_game_id, bundle_base_url, host_reconnecting)) => {
            send_json(
                &outbound_tx,
                json!({
                    "kind": "room_joined",
                    "roomCode": room_code,
                    "gameId": active_game_id,
                    "bundleBaseUrl": bundle_base_url,
                }),
            );
            if host_reconnecting {
                send_json(
                    &outbound_tx,
                    json!({
                        "kind": "host_reconnecting",
                        "graceSeconds": HOST_RECONNECT_GRACE_SECONDS,
                    }),
                );
            }
        }
    }

    let mut rate_window_start = Instant::now();
    let mut messages_in_window: u32 = 0;

    while let Some(Ok(message)) = ws_stream.next().await {
        match message {
            Message::Text(text) => {
                if text.len() > MAXIMUM_MESSAGE_BYTES {
                    continue;
                }
                if rate_window_start.elapsed() >= Duration::from_secs(1) {
                    rate_window_start = Instant::now();
                    messages_in_window = 0;
                }
                messages_in_window += 1;
                if messages_in_window > MAXIMUM_MESSAGES_PER_SECOND {
                    continue;
                }

                let mut rooms = state.rooms.write().await;
                let Some(room) = rooms.get_mut(&room_code) else {
                    break;
                };
                room.last_activity = Instant::now();
                if let Some(host_sender) = &room.host_sender {
                    send_json(
                        host_sender,
                        json!({
                            "kind": "from_player",
                            "playerId": player_id,
                            "payload": text,
                        }),
                    );
                }
            }
            Message::Ping(payload) => {
                let _ = outbound_tx.send(Message::Pong(payload));
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    // Notify host if this was the latest socket for this playerId
    {
        let mut rooms = state.rooms.write().await;
        if let Some(room) = rooms.get_mut(&room_code) {
            let is_current = room
                .players
                .get(&player_id)
                .is_some_and(|player| player.connection_id == player_connection_id);
            if is_current {
                room.players.remove(&player_id);
                if let Some(host_sender) = &room.host_sender {
                    send_json(
                        host_sender,
                        json!({
                            "kind": "player_disconnected",
                            "playerId": player_id,
                        }),
                    );
                }
            }
        }
    }

    writer_task.abort();
}

async fn cleanup_idle_rooms_loop(state: Arc<RelayState>) {
    let mut interval = tokio::time::interval(Duration::from_secs(30));
    loop {
        interval.tick().await;
        let now = Instant::now();
        let mut rooms = state.rooms.write().await;
        let mut user_rooms = state.user_rooms.write().await;
        let expired_codes: Vec<String> = rooms
            .iter()
            .filter(|(_, room)| {
                now.duration_since(room.last_activity)
                    > Duration::from_secs(IDLE_ROOM_TIMEOUT_SECONDS)
            })
            .map(|(code, _)| code.clone())
            .collect();

        for code in expired_codes {
            if let Some(removed_room) = rooms.remove(&code) {
                if user_rooms.get(&removed_room.owner_user_id) == Some(&code) {
                    user_rooms.remove(&removed_room.owner_user_id);
                }
                if let Some(host_sender) = removed_room.host_sender {
                    send_json(
                        &host_sender,
                        json!({ "kind": "room_closed", "reason": "idle_timeout" }),
                    );
                    let _ = host_sender.send(Message::Close(None));
                }
                for player in removed_room.players.values() {
                    send_json(
                        &player.sender,
                        json!({ "kind": "room_closed", "reason": "idle_timeout" }),
                    );
                    let _ = player.sender.send(Message::Close(None));
                }
                info!("Cleaned up idle Pro room {code}");
            }
        }
    }
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "centerconsole_relay=info".into()),
        )
        .init();

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(8080);
    let jwt_secret = std::env::var("RELAY_JWT_SECRET")
        .unwrap_or_default()
        .trim()
        .to_string();
    let allow_dev_tokens = std::env::var("ALLOW_DEV_TOKENS")
        .map(|value| value.eq_ignore_ascii_case("true") || value == "1")
        .unwrap_or(false);

    let state = Arc::new(RelayState {
        jwt_secret,
        allow_dev_tokens,
        rooms: RwLock::new(HashMap::new()),
        user_rooms: RwLock::new(HashMap::new()),
        connection_sequence: std::sync::atomic::AtomicU64::new(0),
    });

    tokio::spawn(cleanup_idle_rooms_loop(Arc::clone(&state)));

    let app = Router::new()
        .route("/health", get(health_handler))
        .route("/ws/host", get(host_websocket_handler))
        .route("/ws/player", get(player_websocket_handler))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let address = SocketAddr::from(([0, 0, 0, 0], port));
    info!("Center Console Pro Relay listening on {address}");
    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("failed to bind relay port");
    axum::serve(listener, app)
        .await
        .expect("relay server exited unexpectedly");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn room_code_validation_allows_five_or_six_unambiguous_characters() {
        assert!(is_valid_room_code("K7M9P"));
        assert!(is_valid_room_code("K7M9P2"));
        assert!(!is_valid_room_code("K7M9"));
        assert!(!is_valid_room_code("K7M9P23"));
        assert!(!is_valid_room_code("K7M9O0")); // O and 0 excluded
        assert!(!is_valid_room_code("K7M9IL")); // I and L excluded
    }

    #[test]
    fn generated_room_codes_are_six_characters_and_valid() {
        let rooms = HashMap::new();
        for _ in 0..50 {
            let code = generate_unique_room_code(&rooms);
            assert_eq!(code.len(), DEFAULT_ROOM_CODE_LENGTH);
            assert!(is_valid_room_code(&code));
        }
    }
}
