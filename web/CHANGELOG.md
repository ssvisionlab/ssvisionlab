# Changelog

All notable changes to the SSVisionLab project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.3.1] - 2026-07-07
### Reorganized
- Cleaned up project root and centralized component-library packages.
- Created `/docs` directory and moved specifications, architecture docs, and developer standards there.
- Overhauled Vite asset-serving pipeline via custom dev server and build-time plugin.
- Eliminated `/public/component-library` redundancy to strictly keep public folder restricted to clean web assets.
- Cleaned up unused/legacy code from `/src`.

## [0.3.0] - Initial Release
- Core Abstraction Layer implementation.
- Standard passive component pack integration.
- Responsive schematic editor layout.
