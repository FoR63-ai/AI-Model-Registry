#!/usr/bin/env bash
# Validates the generated ISO 19139 metadata (data/iso19139/*.xml) against the
# official ISO 19139 (2007-04-17) and GML 3.2.1 XML schemas.
#
#   npm run check-iso        (needs git, xmllint and access to github.com)
#
# The schemas are fetched once from a GitHub mirror of schemas.opengis.net
# (github.com/highsource/ogc-schemas) into .cache/xsd/ and resolved locally
# through an XML catalog, so validation itself needs no network.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cache="$root/.cache/xsd"
mirror="$cache/ogc-schemas"
ogc="$mirror/schemas/src/main/resources-original/ogc"
w3c="$mirror/demos/csw/2.0.2/schemas/w3c"

command -v xmllint >/dev/null || { echo "xmllint not found (install libxml2-utils)" >&2; exit 2; }

if [ ! -f "$ogc/iso/19139/20070417/gmd/gmd.xsd" ]; then
  echo "Fetching ISO 19139 and GML schemas…"
  rm -rf "$mirror"
  mkdir -p "$cache"
  git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/highsource/ogc-schemas.git "$mirror"
  git -C "$mirror" sparse-checkout set --no-cone \
    'schemas/src/main/resources-original/ogc/iso/19139/20070417/' \
    'schemas/src/main/resources-original/ogc/gml/3.2.1/' \
    'demos/csw/2.0.2/schemas/w3c/'
  git -C "$mirror" checkout -q
fi

cat > "$cache/catalog.xml" <<EOF
<?xml version="1.0"?>
<catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
  <rewriteSystem systemIdStartString="http://schemas.opengis.net/" rewritePrefix="file://$ogc/"/>
  <rewriteURI uriStartString="http://schemas.opengis.net/" rewritePrefix="file://$ogc/"/>
  <rewriteSystem systemIdStartString="http://standards.iso.org/ittf/PubliclyAvailableStandards/ISO_19139_Schemas/" rewritePrefix="file://$ogc/iso/19139/20070417/"/>
  <rewriteURI uriStartString="http://standards.iso.org/ittf/PubliclyAvailableStandards/ISO_19139_Schemas/" rewritePrefix="file://$ogc/iso/19139/20070417/"/>
  <system systemId="http://www.w3.org/1999/xlink.xsd" uri="file://$w3c/1999/xlink.xsd"/>
  <uri name="http://www.w3.org/1999/xlink.xsd" uri="file://$w3c/1999/xlink.xsd"/>
  <system systemId="http://www.w3.org/2001/xml.xsd" uri="file://$w3c/2001/xml.xsd"/>
  <uri name="http://www.w3.org/2001/xml.xsd" uri="file://$w3c/2001/xml.xsd"/>
</catalog>
EOF

# One schema that pulls in everything the records use: gmd, gmx (Anchor) and GML 3.2.
cat > "$cache/iso19139-all.xsd" <<'EOF'
<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:x-registry:iso19139-check">
  <xs:import namespace="http://www.isotc211.org/2005/gmd" schemaLocation="http://schemas.opengis.net/iso/19139/20070417/gmd/gmd.xsd"/>
  <xs:import namespace="http://www.isotc211.org/2005/gmx" schemaLocation="http://schemas.opengis.net/iso/19139/20070417/gmx/gmx.xsd"/>
  <xs:import namespace="http://www.opengis.net/gml/3.2" schemaLocation="http://schemas.opengis.net/gml/3.2.1/gml.xsd"/>
</xs:schema>
EOF

shopt -s nullglob
files=("$root"/data/iso19139/*.xml)
if [ ${#files[@]} -eq 0 ]; then
  echo "No files in data/iso19139/ — run npm run build-index first." >&2
  exit 1
fi

XML_CATALOG_FILES="$cache/catalog.xml" xmllint --nonet --noout --schema "$cache/iso19139-all.xsd" "${files[@]}"
