# Dependency security audit

The dependency security audit checks both production and development dependency trees. It applies compatible lockfile-only security updates, then reports remaining advisories. Major-version dependency upgrades require separate compatibility review.

The release branch must remain green after lockfile changes before publishing an APK.

Latest npm audit after compatible lockfile updates: production dependency vulnerabilities = 0. One high-severity transitive `tar` advisory remains in the development-only dependency tree; it requires a parent-package compatibility review rather than a forced major override.
