# Center Console Beta Infrastructure (AWS + Terraform)

Lean, ~\$0.50/month AWS stack for hosting `centerconsole.games` (static website + macOS/Windows installer downloads over CloudFront HTTPS).

## First-Time Setup (~5 minutes)

1. **Create a Terraform state S3 bucket** once in AWS (e.g., `centerconsole-terraform-state-<your-unique-suffix>` in `us-east-2`, with versioning enabled; if you create it in another region, set `TF_STATE_REGION` below to match).
2. **Add GitHub Repository Secrets** (*Settings → Secrets and variables → Actions → Secrets*):
   - `AWS_ACCESS_KEY_ID` (required)
   - `AWS_SECRET_ACCESS_KEY` (required)
   - `TF_STATE_BUCKET` (required — the bucket name from step 1)
   - `BUG_WEBHOOK_URL` *(optional)* — Discord or Slack incoming webhook URL for Beta bug report alerts (mapped to `TF_VAR_bug_webhook_url`, defaults to empty)
3. *(Optional)* **GitHub Repository Variables** (*Actions → Variables*):
   - `DOMAIN_NAME` (defaults to `centerconsole.games`)
   - `AWS_REGION` (defaults to `us-west-2` — primary AWS region for application resources)
   - `TF_STATE_REGION` (defaults to `us-east-2` — AWS region of the `TF_STATE_BUCKET` S3 backend)
   - `CREATE_ROUTE53_ZONE` (`false` if you registered `centerconsole.games` directly in Route 53 so Route 53 already created the hosted zone; `true` if you bought it at another registrar like Namecheap or Cloudflare)
4. **Run the workflow:** Go to **Actions → Deploy Center Console Beta → Run workflow**.
   - **If you bought the domain outside Route 53:** On the first run, Terraform will create the Route 53 hosted zone and wait for ACM DNS validation. Copy the 4 `NS` records from the Route 53 hosted zone in the AWS Console and paste them into your registrar's custom nameservers—ACM validates automatically within ~2 minutes!
