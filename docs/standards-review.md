# Standards review

Which metadata standards the registry should align with (TODO item 3).
Checked November 2026 against each standard's own repository; sources at the end.
Some official sites could not be reached from the environment this was written
in, so points marked *(not verified)* should be checked before relying on them.

## Recommendation in short

| Use | Standard | Recommendation |
|---|---|---|
| Models | **STAC Machine Learning Model (MLM) extension** | Align with it: closest match to our model fields. Map our drop-downs to its values now; add a STAC export later. |
| Datasets | **ISO 19115** (+ ISO 19157) | **Done:** dataset fields follow ISO 19115, and every dataset is exported as ISO 19139 XML for geoportals and catalogues. |
| Datasets | **OGC TrainingDML-AI** | Next target for dataset records — builds on ISO 19115 and adds training-data specifics (labels, tasks). Export later. |
| Datasets | **Croissant** (MLCommons) | Watch; consider an export if users want ML-tooling interoperability. Still under development. |
| Catalogue | **OGC API – Records** | Not now — needs a server. Revisit if other catalogues want to harvest the registry. |
| Catalogue | **GeoDCAT-AP** | Not now — relevant only if the registry should be harvested by EU data portals. |
| Licenses | **SPDX identifiers** | Done in this update: the License drop-down uses SPDX ids. |

The realistic path is: keep our simple, human-friendly fields, keep the
drop-down values mappable to these standards, and add export scripts that
produce standard records when someone needs them. For datasets this has been
done for ISO 19115 (see below).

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

## Datasets: ISO 19115

ISO 19115 is the international standard for geographic metadata. INSPIRE
metadata and the national geoportals of European mapping agencies are built
on it, so dataset records now follow it:

- The form and detail page group the fields in five sections: Identification,
  Coverage, Content, Access, Further information. Each field's guidance names
  the ISO element it fills.
- Fields added for ISO 19115: contact e-mail, topic category, publication
  date, bounding box, structured time period, and a link to an existing
  (authoritative) metadata record. "Source" became "Source and processing"
  (the ISO lineage) and "Annotations" became "Annotations and quality".
- The list is kept short on purpose: optional ISO elements that would rarely
  be filled in for training data (role, purpose, separate identifier, access
  constraints, update frequency, separate lineage and data quality fields)
  were left out after a first version had them. The export fills the role
  with *pointOfContact* and the identifier with the registry ID.
- `npm run build-index` writes each dataset as **ISO 19139 XML** — the XML
  encoding of ISO 19115 that INSPIRE and GeoNetwork use — to
  `data/iso19139/<id>.xml`. The dataset page links to it.
- `npm run check-iso` validates those files against the official ISO 19139
  (2007-04-17) and GML 3.2.1 schemas. All current files validate.

### Field mapping

| Registry field | ISO 19115 element (ISO 19139 path, abbreviated) |
|---|---|
| ID | `fileIdentifier` (prefixed) and citation identifier |
| Dataset name | `citation/CI_Citation/title` |
| Organisation, Contact e-mail | `pointOfContact/CI_ResponsibleParty` (organisationName, electronicMailAddress, role *pointOfContact*); also the metadata `contact` |
| Data type | `spatialRepresentationType` (raster/elevation → grid, vector → vector, text → textTable; none for point clouds) |
| Topic category | `topicCategory` |
| Description | `abstract` |
| Publication date | `citation/…/date` (dateType *publication*) |
| Spatial coverage | `extent/EX_Extent/description` |
| Bounding box | `extent/…/EX_GeographicBoundingBox` |
| Time period | `extent/…/EX_TemporalExtent` (gml:TimePeriod) |
| Spatial resolution | `spatialResolution` — distance in metres, or equivalent scale; other text (e.g. point density) is not exported |
| Coordinate reference system | `referenceSystemInfo` (EPSG codes, as http://www.opengis.net/def/crs/EPSG/0/… links) |
| Source and processing | `dataQualityInfo/…/LI_Lineage/statement` |
| Annotations and quality, Size, More information | `supplementalInformation` |
| Format | `distributionInfo/…/distributionFormat` |
| Access link, Existing metadata record | `distributionInfo/…/transferOptions/…/onLine` (plus a link to the registry page) |
| License | `resourceConstraints/MD_LegalConstraints/useConstraints` + `otherConstraints` (SPDX link) |
| Tags | `descriptiveKeywords` |
| Last updated | `dateStamp` |

### Known gaps

- **INSPIRE conformance** needs more than ISO 19115 validity: at least one
  GEMET INSPIRE theme keyword, a conformity statement and the resource
  language. The export is a good starting point for a geoportal, but an
  agency publishing it under INSPIRE should complete it there.
- **Data quality** is part of the free-text "Annotations and quality" field.
  ISO 19157 expects structured reports (a measure, a method and a result per
  quality element); mapping free text into those would be guesswork.
- **Access constraints** (INSPIRE "limitations on public access") are not
  collected; the access link and license cover this for users. Add them in
  the geoportal if publishing under INSPIRE.
- **Annotations** (labels and classes) have no natural ISO 19115 element.
  OGC TrainingDML-AI covers them properly and is the logical next step.
- The export uses **ISO 19139** (the encoding of ISO 19115:2003), because
  INSPIRE and most European catalogues still use it. GeoNetwork can convert
  it to the newer ISO 19115-3 encoding.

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

0. Done: dataset records follow ISO 19115 and are exported as ISO 19139 XML.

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
- ISO 19139 and GML 3.2.1 XML schemas (mirror of schemas.opengis.net) — https://github.com/highsource/ogc-schemas
