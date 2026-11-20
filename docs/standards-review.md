# Standards review

Which metadata standards the registry should align with (TODO item 3).
Checked November 2026 against each standard's own repository; sources at the end.
Some official sites could not be reached from the environment this was written
in, so points marked *(not verified)* should be checked before relying on them.

## Recommendation in short

| Use | Standard | Recommendation |
|---|---|---|
| Models | **STAC Machine Learning Model (MLM) extension** | Align with it: closest match to our model fields. Map our drop-downs to its values now; add a STAC export later. |
| Datasets | **OGC TrainingDML-AI** | Preferred target for dataset records — geospatial, OGC, has a JSON encoding. Export later. |
| Datasets | **Croissant** (MLCommons) | Watch; consider an export if users want ML-tooling interoperability. Still under development. |
| Catalogue | **OGC API – Records** | Not now — needs a server. Revisit if other catalogues want to harvest the registry. |
| Catalogue | **GeoDCAT-AP** | Not now — relevant only if the registry should be harvested by EU data portals. |
| Licenses | **SPDX identifiers** | Done in this update: the License drop-down uses SPDX ids. |

Nothing here requires changing the registry's own JSON format today. The
realistic path is: keep our simple, human-friendly fields, keep the
drop-down values mappable to these standards, and add export scripts that
produce standard records when someone needs them.

## Models: STAC MLM extension

- Version 1.6.0, maturity "Candidate". Describes "machine learning models
  trained on overhead imagery" — exactly this registry's domain.
- Required fields `mlm:name`, `mlm:architecture`, `mlm:tasks`, `mlm:input`,
  `mlm:output` correspond to our Model name, Architecture, AI task, Input
  specification and Output specification. It also covers framework, pretrained
  source, hardware and links to training datasets — our Training datasets
  field fits that.
- Main gap: its input/output are structured (bands, shapes, value ranges),
  ours are free text. An export would carry our text as descriptions until
  structured fields are added.

How our AI task drop-down maps to `mlm:tasks`:

| Our AI task | `mlm:tasks` value |
|---|---|
| Image classification | `scene-classification` (or `classification`) |
| Semantic segmentation | `semantic-segmentation` |
| Object detection | `object-detection` |
| Change detection | *(no exact value — use `segmentation` or `classification` plus a description)* |
| Super-resolution | `super-resolution` |
| Point cloud classification | `classification` |
| Point cloud segmentation | `semantic-segmentation` |
| Document understanding | *(no exact value — not an overhead-imagery task)* |

MLM also lists `instance-segmentation`, `panoptic-segmentation`, `regression`,
`similarity-search`, `generative`, `image-captioning` and `downscaling`. If
submitters often pick "Other" for one of these, add it to our drop-down.

## Datasets: OGC TrainingDML-AI and Croissant

- **TrainingDML-AI** (Training Data Markup Language for AI) is an OGC standard
  in three parts, each at version 1.0: Part 1 conceptual model, Part 2 JSON
  encoding, Part 3 XML encoding. It's purpose-built for geospatial AI
  training data; whether it covers labels, tasks, quality and change tracking
  in the way we'd need is *(not verified)* — read Part 1 before committing.
- **Croissant** is a format for machine-learning datasets from the MLCommons
  Datasets Working Group, built on schema.org's Dataset vocabulary, and
  "currently under development". No geospatial extension was mentioned on its
  repository page.

Our draft dataset fields (data type, source, spatial and temporal coverage,
resolution, CRS, format, size, annotations, license, access) are a subset of
what both describe, so an export to either should be straightforward.

## Catalogue level: OGC API – Records and GeoDCAT-AP

- **OGC API – Records – Part 1: Core** is at version 1.0.0 and "provides
  discovery and access to metadata about geospatial resources (e.g. data,
  services, ML models, etc.)". Parts 2–5 are drafts. Serving it needs an API
  server, which the registry (a static GitHub Pages site) doesn't have.
- **GeoDCAT-AP** (latest v3.1.0) is "an extension of DCAT-AP for describing
  geospatial datasets, dataset series, and services", giving an RDF binding of
  ISO 19115 / INSPIRE metadata. Useful if registry entries should appear in
  EU data portals *(harvesting setup not verified)*.
- **ISO 19115** (geographic metadata) and **ISO 19157** (data quality) sit
  underneath several of these; adopting them directly would be heavier than
  this registry needs *(not verified in this review)*.

## Suggested next steps

1. Confirm the AI task mapping above with the team; add MLM task values to the
   drop-down if submitters need them.
2. When there's demand, write `scripts/export-stac-mlm.mjs` to produce one STAC
   MLM Item per model from `data/models.json`.
3. Read TrainingDML-AI Part 1 and decide whether to export dataset records to
   its JSON encoding.

## Sources

- STAC MLM extension — https://github.com/stac-extensions/mlm
- OGC TrainingDML-AI — https://github.com/opengeospatial/TrainingDML-AI_SWG
- OGC API – Records — https://github.com/opengeospatial/ogcapi-records
- Croissant — https://github.com/mlcommons/croissant
- GeoDCAT-AP — https://github.com/SEMICeu/GeoDCAT-AP
- SPDX license list — https://spdx.org/licenses/
