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
