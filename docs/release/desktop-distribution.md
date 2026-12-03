# Desktop release readiness

Development stays in `Abitesh/Sneak-Peek`. The owner will supply a separate repository for public installers and updates. The current `build.publish` in `package.json` points at the development repository. The macOS workflow accepts version tags and has a release upload path. Keep version tags and publication workflows untouched until the separate destination and approval are in place.

## Local evidence

Builds for this checkpoint use `electron-builder --mac dir --arm64 --publish never` with the local Electron runtime and no signing identity. The existing post-pack script applies a local ad-hoc signature so the ARM64 app can run. It is a private test artifact. Developer ID signing, notarization, Gatekeeper acceptance, Windows signing and public update verification require separate candidate testing.

## Release pipeline

1. Owner supplies the real release repository and approves platform and channel policy. In one change, set the same release owner/repo in the publisher, packaged updater configuration and release notes service. Remove upload privileges from the development workflow. Use one narrowly scoped release-environment credential and require protected approval before copying or promoting artifacts.
2. Build from a reviewed immutable commit on native macOS ARM64 and Windows x64. Store build attestations, dependency inventory, source commit, versioned release notes and candidate checksums. Run installed/offline, integrity, native/asset, lifecycle and data migration checks against the exact candidate.
3. Sign macOS app and updater ZIP with Developer ID, notarize the app and installation image and verify stapling and fresh-machine Gatekeeper behavior. Authenticode-sign and timestamp Windows installers and executables. Verify signer identity, package digests, metadata/artifact hashes and the native runtime before promotion.
4. Generate update metadata and blockmaps from the same signed artifacts. Publish reviewed checksums and signatures next to those artifacts, with release notes and minimum supported versions. Test updates from the previous supported version, rejection of invalid signatures and checksums, downgrade rejection, interrupted downloads and rejected or unavailable release feeds on both platforms.
5. Keep stable and prerelease channels independent. On a bad release, halt promotion and publish a higher-version signed rebuild of the last known-good source following compatible data migrations. Keep the previous signed artifacts and backup/restore instructions available for an owner-supervised recovery.

The checked-in local build flow leaves the update feed and publication settings unchanged. This checkpoint does not grant a release credential, activate a feed or authorize a publication.
