# Dependency security audit

The dependency security audit checks both production and development dependency trees. It applies compatible lockfile-only security updates, then reports remaining advisories. Major-version dependency upgrades require separate compatibility review.

The release branch must remain green after lockfile changes before publishing an APK.
