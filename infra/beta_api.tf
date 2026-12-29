data "archive_file" "beta_api_lambda" {
  type        = "zip"
  source_file = "${path.module}/beta_api_lambda/index.mjs"
  output_path = "${path.module}/beta_api_lambda.zip"
}

resource "aws_dynamodb_table" "bugs" {
  name         = "centerconsole-${var.environment}-bugs"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "bugId"

  attribute {
    name = "bugId"
    type = "S"
  }
}

resource "aws_dynamodb_table" "waitlist" {
  name         = "centerconsole-${var.environment}-waitlist"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "email"

  attribute {
    name = "email"
    type = "S"
  }
}

resource "aws_iam_role" "beta_api_lambda" {
  name = "centerconsole-${var.environment}-api-lambda-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "beta_api_lambda_logs" {
  role       = aws_iam_role.beta_api_lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "beta_api_lambda_dynamodb" {
  name = "centerconsole-${var.environment}-api-dynamodb"
  role = aws_iam_role.beta_api_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["dynamodb:PutItem"]
      Resource = [
        aws_dynamodb_table.bugs.arn,
        aws_dynamodb_table.waitlist.arn
      ]
    }]
  })
}

resource "aws_lambda_function" "beta_api" {
  function_name    = "centerconsole-${var.environment}-api"
  role             = aws_iam_role.beta_api_lambda.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = data.archive_file.beta_api_lambda.output_path
  source_code_hash = data.archive_file.beta_api_lambda.output_base64sha256
  memory_size      = 128
  timeout          = 10

  environment {
    variables = {
      BUGS_TABLE      = aws_dynamodb_table.bugs.name
      WAITLIST_TABLE  = aws_dynamodb_table.waitlist.name
      BUG_WEBHOOK_URL = var.bug_webhook_url
    }
  }
}

resource "aws_apigatewayv2_api" "beta_api" {
  name          = "centerconsole-${var.environment}-api"
  protocol_type = "HTTP"

  cors_configuration {
    allow_headers = ["Content-Type"]
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_origins = ["*"]
  }
}

resource "aws_apigatewayv2_integration" "beta_api_lambda" {
  api_id                 = aws_apigatewayv2_api.beta_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.beta_api.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "beta_api_default" {
  api_id    = aws_apigatewayv2_api.beta_api.id
  route_key = "$default"
  target    = "integrations/${aws_apigatewayv2_integration.beta_api_lambda.id}"
}

resource "aws_apigatewayv2_stage" "beta_api_default" {
  api_id      = aws_apigatewayv2_api.beta_api.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_rate_limit  = 10
    throttling_burst_limit = 20
  }
}

resource "aws_lambda_permission" "beta_api_gateway" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.beta_api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.beta_api.execution_arn}/*/*"
}

# Custom HTTPS domain: https://api.centerconsole.games
resource "aws_acm_certificate" "api" {
  domain_name       = "api.${var.domain_name}"
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "api_certificate_validation" {
  for_each = {
    for option in aws_acm_certificate.api.domain_validation_options : option.domain_name => {
      name   = option.resource_record_name
      record = option.resource_record_value
      type   = option.resource_record_type
    }
  }

  allow_overwrite = true
  name            = each.value.name
  records         = [each.value.record]
  ttl             = 60
  type            = each.value.type
  zone_id         = local.route53_zone_id
}

resource "aws_acm_certificate_validation" "api" {
  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for record in aws_route53_record.api_certificate_validation : record.fqdn]
}

resource "aws_apigatewayv2_domain_name" "api" {
  domain_name = "api.${var.domain_name}"

  domain_name_configuration {
    certificate_arn = aws_acm_certificate_validation.api.certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

resource "aws_apigatewayv2_api_mapping" "beta_api" {
  api_id      = aws_apigatewayv2_api.beta_api.id
  domain_name = aws_apigatewayv2_domain_name.api.id
  stage       = aws_apigatewayv2_stage.beta_api_default.id
}

resource "aws_route53_record" "api_a" {
  zone_id = local.route53_zone_id
  name    = "api.${var.domain_name}"
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.api.domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.api.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "api_aaaa" {
  zone_id = local.route53_zone_id
  name    = "api.${var.domain_name}"
  type    = "AAAA"

  alias {
    name                   = aws_apigatewayv2_domain_name.api.domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.api.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}
