output "site_url" {
  value       = "https://${var.domain_name}"
  description = "Live HTTPS URL for Center Console"
}

output "bugs_api_url" {
  value       = "https://api.${var.domain_name}/bugs"
  description = "Live HTTPS endpoint for Beta bug reports"
}

output "waitlist_api_url" {
  value       = "https://api.${var.domain_name}/waitlist"
  description = "Live HTTPS endpoint for Beta email waitlist signups"
}

output "web_bucket_name" {
  value       = aws_s3_bucket.web.id
  description = "S3 bucket storing web/ and /downloads/* installers"
}

output "cloudfront_distribution_id" {
  value       = aws_cloudfront_distribution.web.id
  description = "CloudFront distribution ID for cache invalidation"
}

output "cloudfront_domain_name" {
  value       = aws_cloudfront_distribution.web.domain_name
  description = "CloudFront distribution domain name"
}

output "users_table_name" {
  value       = aws_dynamodb_table.users.name
  description = "DynamoDB table storing Google users and Pro subscription state"
}

output "relay_url" {
  value       = var.enable_pro_relay ? "wss://relay.${var.domain_name}" : ""
  description = "Live WSS URL for the Center Console Pro Rust relay"
}

output "relay_instance_id" {
  value       = var.enable_pro_relay ? aws_instance.relay[0].id : ""
  description = "EC2 instance ID for SSM deployments of the Rust relay"
}

output "route53_name_servers" {
  value       = var.create_route53_zone ? aws_route53_zone.primary[0].name_servers : data.aws_route53_zone.existing[0].name_servers
  description = "Set these 4 NS records at your domain registrar if you bought the domain outside Route 53"
}
