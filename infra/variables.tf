variable "environment" {
  type        = string
  default     = "beta"
  description = "Deployment environment name"
}

variable "aws_region" {
  type        = string
  default     = "us-west-2"
  description = "Primary AWS region for S3 storage"
}

variable "domain_name" {
  type        = string
  default     = "centerconsole.games"
  description = "Primary custom domain name for Center Console"
}

variable "create_route53_zone" {
  type        = bool
  default     = true
  description = "Set true to create the Route 53 hosted zone in Terraform, or false to look up an existing hosted zone"
}

variable "bug_webhook_url" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Optional Discord or Slack incoming webhook URL for Beta bug report alerts"
}

variable "relay_jwt_secret" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Shared HS256 secret used by the API Lambda to sign Pro session JWTs and by the Rust relay to verify them"
}

variable "google_client_id" {
  type        = string
  default     = ""
  description = "Google OAuth 2.0 Web Client ID for Pro Sign in with Google"
}

variable "google_client_secret" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Google OAuth 2.0 Web Client Secret"
}

variable "stripe_secret_key" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Stripe Secret API Key for Pro subscription Checkout & Billing Portal"
}

variable "stripe_webhook_secret" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Stripe Webhook signing secret (whsec_...)"
}

variable "stripe_pro_price_id" {
  type        = string
  default     = ""
  description = "Stripe recurring monthly Price ID (price_...) for Center Console Pro"
}

variable "enable_pro_relay" {
  type        = bool
  default     = true
  description = "Provision the t4g.nano EC2 + Caddy Rust WebSocket relay for Pro Mode"
}
