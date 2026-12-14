# Dependency security audit

The GitHub Actions workflow `.github/workflows/dependency-security-audit.yml` audits both the full dependency tree and production-only dependencies for this branch. Review the generated `MRUNEEL-Dependency-Audit` artifact before upgrading packages; prefer non-breaking fixes and rerun the Android/backend checks after updating the lockfile.

The Render build currently reports npm audit findings. Do not run a blind major-version upgrade in production.

Audit reports should be reviewed for both production and development dependency trees; prioritize production-impacting critical/high advisories and apply only compatible fixes.

Lockfile remediation uses npm's compatible security updates only; major-version upgrades remain a separate review.
