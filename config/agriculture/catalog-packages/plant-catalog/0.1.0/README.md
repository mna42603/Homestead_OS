# Homestead OS Plant Catalog Package v0.1.0

This directory stores the complete plant catalog handoff as a versioned supplemental import package. It does **not** replace or bypass the active `config/agriculture/crops.yaml` authority and is not referenced by `config-manifest.yaml`.

## Package contents

The archive contains 192 cultivated plant concepts, schemas, companion and bed-planning rules, rotation rules, curation queues, source/licensing manifests, attribution, validation results, and integration notes.

The binary ZIP is stored as Base64 text because this package was added through the GitHub contents API.

### Decode

PowerShell:

```powershell
[IO.File]::WriteAllBytes(
  "homestead_os_plant_catalog_v0_1.zip",
  [Convert]::FromBase64String((Get-Content "homestead_os_plant_catalog_v0_1.zip.b64" -Raw).Trim())
)
```

Linux/macOS:

```bash
base64 --decode homestead_os_plant_catalog_v0_1.zip.b64 > homestead_os_plant_catalog_v0_1.zip
```

Verify the decoded archive against `package-manifest.json` before extraction.

## Integration boundary

Codex should inspect and reconcile the existing Garden catalog implementation before importing any records. Required order of precedence remains:

1. crop-plan/user override
2. selected variety or rootstock override
3. regional knowledge pack
4. production-system pack
5. cultivated-plant default
6. taxonomy-only fallback

Broad defaults must not silently overwrite current reviewed records. Import values as versioned assertions with provenance, conflict handling, and review status.

## Related GitHub scope

- #22 — active Garden catalog authority and planting-area foundation
- #25 — cover crops, soil health, rotation, succession, and recalculation
- #134 — versioned knowledge catalogs, provenance, licensing, and explainability
