data "aws_vpc" "default" {
  count   = var.enable_pro_relay ? 1 : 0
  default = true
}

data "aws_ami" "amazon_linux_arm64" {
  count       = var.enable_pro_relay ? 1 : 0
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-arm64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_iam_role" "relay_ec2" {
  count = var.enable_pro_relay ? 1 : 0
  name  = "centerconsole-${var.environment}-relay-ec2-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "ec2.amazonaws.com"
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "relay_ssm" {
  count      = var.enable_pro_relay ? 1 : 0
  role       = aws_iam_role.relay_ec2[0].name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy" "relay_s3_read" {
  count = var.enable_pro_relay ? 1 : 0
  name  = "centerconsole-${var.environment}-relay-s3-read"
  role  = aws_iam_role.relay_ec2[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:GetObject"]
      Resource = "${aws_s3_bucket.web.arn}/relay/*"
    }]
  })
}

resource "aws_iam_instance_profile" "relay_ec2" {
  count = var.enable_pro_relay ? 1 : 0
  name  = "centerconsole-${var.environment}-relay-ec2-profile"
  role  = aws_iam_role.relay_ec2[0].name
}

resource "aws_security_group" "relay_ec2" {
  count       = var.enable_pro_relay ? 1 : 0
  name        = "centerconsole-${var.environment}-relay-ec2-sg"
  description = "Allow HTTP (ACME) and HTTPS/WSS to Center Console Pro Relay"
  vpc_id      = data.aws_vpc.default[0].id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_instance" "relay" {
  count                  = var.enable_pro_relay ? 1 : 0
  ami                    = data.aws_ami.amazon_linux_arm64[0].id
  instance_type          = "t4g.nano"
  iam_instance_profile   = aws_iam_instance_profile.relay_ec2[0].name
  vpc_security_group_ids = [aws_security_group.relay_ec2[0].id]

  user_data = <<-EOF
    #!/bin/bash
    set -euxo pipefail

    # Install Caddy for automatic Let's Encrypt TLS on relay.${var.domain_name}
    dnf install -y 'dnf-command(copr)' || true
    curl -fsSL "https://caddyserver.com/api/download?os=linux&arch=arm64" -o /usr/local/bin/caddy
    chmod +x /usr/local/bin/caddy

    mkdir -p /etc/caddy /opt/centerconsole-relay
    cat <<CADDYEOF > /etc/caddy/Caddyfile
    relay.${var.domain_name} {
      reverse_proxy 127.0.0.1:8080
    }
    CADDYEOF

    cat <<'ENVEOF' > /etc/centerconsole-relay.env
    PORT=8080
    RELAY_JWT_SECRET=${var.relay_jwt_secret}
    ENVEOF
    chmod 600 /etc/centerconsole-relay.env

    cat <<SVCEOF > /etc/systemd/system/caddy.service
    [Unit]
    Description=Caddy Auto-TLS Proxy
    After=network-online.target
    Wants=network-online.target

    [Service]
    ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
    ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
    Restart=always
    RestartSec=5

    [Install]
    WantedBy=multi-user.target
    SVCEOF

    cat <<RELAYEOF > /etc/systemd/system/centerconsole-relay.service
    [Unit]
    Description=Center Console Pro WebSocket Relay
    After=network-online.target

    [Service]
    EnvironmentFile=/etc/centerconsole-relay.env
    ExecStart=/opt/centerconsole-relay/centerconsole-relay
    Restart=always
    RestartSec=3

    [Install]
    WantedBy=multi-user.target
    RELAYEOF

    systemctl daemon-reload
    systemctl enable --now caddy.service

    # Pull initial binary if already uploaded to S3
    if aws s3 cp "s3://${aws_s3_bucket.web.id}/relay/centerconsole-relay" /opt/centerconsole-relay/centerconsole-relay; then
      chmod +x /opt/centerconsole-relay/centerconsole-relay
      systemctl enable --now centerconsole-relay.service
    fi
  EOF

  tags = {
    Name = "centerconsole-${var.environment}-relay"
  }
}

resource "aws_eip" "relay" {
  count    = var.enable_pro_relay ? 1 : 0
  instance = aws_instance.relay[0].id
  domain   = "vpc"
}

resource "aws_route53_record" "relay_a" {
  count   = var.enable_pro_relay ? 1 : 0
  zone_id = local.route53_zone_id
  name    = "relay.${var.domain_name}"
  type    = "A"
  ttl     = 60
  records = [aws_eip.relay[0].public_ip]
}
