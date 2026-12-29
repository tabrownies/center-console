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

output "route53_name_servers" {
  value       = var.create_route53_zone ? aws_route53_zone.primary[0].name_servers : data.aws_route53_zone.existing[0].name_servers
  description = "Set these 4 NS records at your domain registrar if you bought the domain outside Route 53"
}
