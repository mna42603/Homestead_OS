# Update Center contract - V1

The Update Center is a truthful read surface for the installed Homestead OS
version, channel, Windows/x64 target, data schema, entitlement coverage, and
signed release manifest. It never says that an installation is current unless a
fresh authorized manifest matches the installed version.

A signed manifest binds its stable channel, product target, platform,
architecture, schema compatibility, publication time, withdrawal state, and
package digest. Eligibility compares the signed release publication time with
the signed entitlement coverage end time; download time never extends coverage.
The cumulative delta is chronological and includes skipped version notes for
features, fixes, security, privacy, migrations, configuration, providers,
deprecations, limitations, and platform requirements.

No online update source is enabled by default. Checks require separate consent
through the external-service boundary. The offline signed manifest/package and
entitlement-import paths remain available. Only a recently elevated owner can
change check settings, import an entitlement, stage a package, or authorize an
installation. The UI does not expose a pretend action when no verified source
is configured.

Coverage affects only eligibility for releases/support. It never deletes,
encrypts, conceals, or blocks local records, backup, export, restore, or
recovery. Where no current authorized price or offer exists, the product says
Contact publisher and supports signed offline entitlement import; it does not
invent pricing, urgency, or a commerce data flow. Demo renders only a clearly
synthetic release and performs no production release, licensing, or commerce
call.
