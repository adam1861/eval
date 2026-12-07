# Security

## Demo scope

The portfolio application has no backend, authentication provider, database, credential configuration, payment integration, or live AI calls. All sample people use reserved `example.com` addresses. The role picker changes the displayed interface and grants no real privileges.

Changes are kept in JavaScript memory until reload. File contents are not uploaded; local photo previews stay in the browser. Avoid entering real personal information in demonstration forms. The original Python pipeline remains separate reference source; running its provider-backed tools is outside the static demo.

## Repository review

The portfolio conversion included a Gitleaks scan of the current source and all locally reachable Git history, plus a manual check for environment files, literal credentials, deployment URLs, auth headers, and external form integrations. No real embedded credentials were identified. One historical documentation example contained a placeholder bearer header; `.gitleaksignore` records only that exact historical finding. No broad secret rules are disabled.

Automated scans reduce risk but cannot guarantee that every sensitive value is detectable. Never commit credentials, private keys, real student records, database exports, or private uploads. `.gitignore` excludes environment files, local pipeline artifacts, and common private-key formats.

If a genuine credential is ever discovered, revoke or rotate it first, remove it from current source, and assess Git history cleanup before publishing. Deleting it only from the latest revision is insufficient.

## Checks

```bash
gitleaks dir --redact .
gitleaks git --redact --log-opts=--all .
cd Eval_interface
npm audit
npm run build
```

CI builds the frontend and scans the checkout and complete fetched history. Review findings privately and avoid posting sensitive values to public issues.

## Reporting

Use GitHub's private vulnerability reporting feature if it is enabled for the repository. Otherwise, contact the repository owner privately. Do not include credentials or personal records in a public issue.
