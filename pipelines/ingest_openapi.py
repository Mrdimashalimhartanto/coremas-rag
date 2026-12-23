import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import yaml

from pipelines.sanitize import sanitize_text


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _clean_text(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return value.strip()


def _common_path_prefix(paths: List[str]) -> str:
    """Cari common prefix statis dari daftar path OpenAPI (berhenti sebelum {param})."""
    split_paths = [
        [seg for seg in p.strip().split("/") if seg]
        for p in paths
        if isinstance(p, str) and p.strip()
    ]
    if not split_paths:
        return "/"

    prefix: List[str] = []
    for parts in zip(*split_paths):
        first = parts[0]
        if first.startswith("{") and first.endswith("}"):
            break
        if all(part == first for part in parts):
            prefix.append(first)
        else:
            break

    return "/" + "/".join(prefix) if prefix else "/"


def _describe_security_scheme(name: str, schemes: Dict[str, Any]) -> str:
    scheme = schemes.get(name) if isinstance(schemes, dict) else None
    if not isinstance(scheme, dict):
        return f"`{name}`"

    scheme_type = str(scheme.get("type", "")).lower()
    http_scheme = str(scheme.get("scheme", "")).lower()
    bearer_format = scheme.get("bearerFormat")

    if scheme_type == "http" and http_scheme == "basic":
        return f"`{name}` (HTTP Basic — `Authorization: Basic <base64(user:pass)>`)"
    if scheme_type == "http" and http_scheme == "bearer":
        fmt = f" {bearer_format}" if bearer_format else ""
        return f"`{name}` (Bearer{fmt} — `Authorization: Bearer <token>`)"
    if scheme_type:
        return f"`{name}` ({scheme_type})"
    return f"`{name}`"


def _extract_auth_info(
    security_reqs: Any, security_schemes: Dict[str, Any]
) -> tuple[str, List[str]]:
    """Kembalikan (label_auth, daftar_nama_scheme) dari blok security OpenAPI."""
    if not isinstance(security_reqs, list) or len(security_reqs) == 0:
        return "None / unspecified", []

    scheme_names: List[str] = []
    for req in security_reqs:
        if not isinstance(req, dict):
            continue
        for scheme_name in req.keys():
            if scheme_name not in scheme_names:
                scheme_names.append(scheme_name)

    if not scheme_names:
        return "None / unspecified", []

    label = " atau ".join(
        _describe_security_scheme(name, security_schemes) for name in scheme_names
    )
    return label, scheme_names


def _primary_auth_scheme_code(scheme_names: List[str]) -> str:
    if not scheme_names:
        return "NONE"
    lowered = [s.lower() for s in scheme_names]
    has_basic = any("basic" in s for s in lowered)
    has_jwt = any("jwt" in s or "bearer" in s for s in lowered)
    if has_basic and has_jwt:
        return "BASIC+JWT"
    if has_basic:
        return "BASIC"
    if has_jwt:
        return "JWT"
    return scheme_names[0].upper()


def parse_openapi_to_api_cards(
    file_path: Path, service_code: str = "mint-service"
) -> List[Dict[str, Any]]:
    """Mengubah setiap operation OpenAPI/Swagger menjadi API Card + API Index per modul."""
    raw_text = sanitize_text(file_path.read_text(encoding="utf-8"))
    if file_path.suffix.lower() in (".yaml", ".yml"):
        spec = yaml.safe_load(raw_text) or {}
    else:
        spec = json.loads(raw_text) or {}

    info = spec.get("info") if isinstance(spec.get("info"), dict) else {}
    api_title = _clean_text(info.get("title"))
    api_version = _clean_text(info.get("version"))
    api_description = _clean_text(info.get("description"))

    tag_descriptions: Dict[str, str] = {}
    for tag in spec.get("tags", []) or []:
        if isinstance(tag, dict) and tag.get("name"):
            desc = _clean_text(tag.get("description"))
            if desc:
                tag_descriptions[str(tag["name"])] = desc

    components = (
        spec.get("components") if isinstance(spec.get("components"), dict) else {}
    )
    security_schemes = (
        components.get("securitySchemes")
        if isinstance(components.get("securitySchemes"), dict)
        else {}
    )
    global_security = spec.get("security") or []
    paths = spec.get("paths") if isinstance(spec.get("paths"), dict) else {}

    chunks: List[Dict[str, Any]] = []
    module_entries: Dict[str, List[Dict[str, str]]] = {}

    for path, path_item in paths.items():
        if not isinstance(path_item, dict):
            continue
        for method, op in path_item.items():
            if method.lower() not in ("get", "post", "put", "patch", "delete"):
                continue
            if not isinstance(op, dict):
                continue

            method_upper = method.upper()
            op_id = op.get("operationId", f"{method_upper}_{path}")
            summary = _clean_text(op.get("summary"))
            description = _clean_text(op.get("description"))
            tags = op.get("tags") or ["general"]
            module_name = str(tags[0]) if tags else "general"

            # OpenAPI: op["security"] == [] berarti eksplisit tanpa auth (override global)
            op_security = op["security"] if "security" in op else global_security
            auth_info, auth_schemes = _extract_auth_info(op_security, security_schemes)

            params_lines = []
            for p in op.get("parameters", []) or []:
                if not isinstance(p, dict):
                    continue
                req = "required" if p.get("required") else "optional"
                schema_type = (p.get("schema") or {}).get("type", "string")
                params_lines.append(
                    f"  - `{p.get('name')}` ({p.get('in')}, {schema_type}, {req}): {p.get('description', '')}"
                )

            req_body_text = ""
            if isinstance(op.get("requestBody"), dict):
                content = op["requestBody"].get("content") or {}
                if "application/json" in content:
                    schema_json = json.dumps(
                        (content["application/json"] or {}).get("schema", {}),
                        ensure_ascii=False,
                        indent=2,
                    )
                    req_body_text = f"```json\n{schema_json}\n```"

            resp_lines = []
            responses = op.get("responses") or {}
            if isinstance(responses, dict):
                for status_code, resp in responses.items():
                    resp_desc = (
                        resp.get("description", "") if isinstance(resp, dict) else ""
                    )
                    resp_lines.append(f"  - `{status_code}`: {resp_desc}")

            card_lines = [
                f"## Endpoint: {method_upper} {path}",
                f"- **Service:** `{service_code}`",
                f"- **Module/Tag:** `{module_name}`",
                f"- **OperationId:** `{op_id}`",
                f"- **Auth:** {auth_info}",
                f"- **Summary:** {summary}",
            ]
            if description:
                card_lines.append(f"- **Description:** {description}")
            if params_lines:
                card_lines.append("- **Parameters:**\n" + "\n".join(params_lines))
            if req_body_text:
                card_lines.append("- **Request Body Schema:**\n" + req_body_text)
            if resp_lines:
                card_lines.append(
                    "- **Responses / Error Codes:**\n" + "\n".join(resp_lines)
                )

            card_text = "\n".join(card_lines)
            section_key = f"{method_upper} {path}"
            meta = {
                "source_file": file_path.name,
                "http_method": method_upper,
                "path": path,
                "operation_id": op_id,
                "summary": summary or op_id,
                "auth_scheme": _primary_auth_scheme_code(auth_schemes),
                "auth_schemes": auth_schemes,
            }
            chunks.append(
                {
                    "service_code": service_code,
                    "module_name": module_name,
                    "doc_type": "OPENAPI",
                    "section_key": section_key,
                    "content_text": card_text,
                    "metadata_json": json.dumps(meta, ensure_ascii=False),
                    "content_hash": _sha256(card_text),
                }
            )

            module_entries.setdefault(module_name, []).append(
                {
                    "method": method_upper,
                    "path": path,
                    "summary": summary or op_id,
                    "operation_id": op_id,
                }
            )

    # 1 API Index chunk per module/tag agar pertanyaan daftar endpoint / modul
    # selalu mendapat daftar lengkap, tidak terpotong top_k retrieval.
    index_auth, index_auth_schemes = _extract_auth_info(
        global_security, security_schemes
    )
    if index_auth == "None / unspecified" and security_schemes:
        index_auth = " atau ".join(
            _describe_security_scheme(name, security_schemes)
            for name in security_schemes.keys()
        )
        index_auth_schemes = list(security_schemes.keys())

    for module_name, entries in module_entries.items():
        method_counts: Dict[str, int] = {}
        for entry in entries:
            method = entry["method"]
            method_counts[method] = method_counts.get(method, 0) + 1

        count_summary = ", ".join(
            f"{count} {method}" for method, count in sorted(method_counts.items())
        )
        base_path = _common_path_prefix([entry["path"] for entry in entries])
        endpoint_lines = [
            (
                f"  {idx}. `{entry['method']} {entry['path']}` — "
                f"{entry['summary']} (operationId: `{entry['operation_id']}`)"
            )
            for idx, entry in enumerate(entries, start=1)
        ]

        header_lines = [
            f"## API Index: {module_name}",
            f"- **Service:** `{service_code}`",
            f"- **Module/Tag:** `{module_name}`",
            f"- **Source File:** `{file_path.name}`",
        ]
        if api_title:
            title_with_ver = (
                f"{api_title} (v{api_version})" if api_version else api_title
            )
            header_lines.append(f"- **OpenAPI Title:** {title_with_ver}")
        if tag_descriptions.get(module_name):
            header_lines.append(f"- **Fungsi Modul:** {tag_descriptions[module_name]}")
        elif api_description:
            header_lines.append(f"- **Deskripsi Spesifikasi:** {api_description}")

        header_lines.extend(
            [
                f"- **Base Path:** `{base_path}`",
                (
                    f"- **Total Endpoints:** {len(entries)} endpoint handler "
                    f"({count_summary})"
                ),
                f"- **Auth:** {index_auth}",
                "- **Daftar Lengkap Endpoint:**",
                *endpoint_lines,
                (
                    f"- **Catatan:** Index ini adalah daftar resmi seluruh "
                    f"{len(entries)} endpoint pada modul `{module_name}` dari "
                    "OpenAPI. Gunakan daftar ini saat pengguna menanyakan "
                    "fungsi modul, jumlah endpoint, atau daftar endpoint controller."
                ),
            ]
        )
        index_text = "\n".join(header_lines)
        section_key = f"API_INDEX {module_name}"
        meta: Dict[str, Any] = {
            "source_file": file_path.name,
            "kind": "api_index",
            "module": module_name,
            "base_path": base_path,
            "endpoint_count": len(entries),
            "method_counts": method_counts,
            "auth_schemes": index_auth_schemes,
        }
        if api_title:
            meta["api_title"] = api_title
        if api_version:
            meta["api_version"] = api_version
        if api_description:
            meta["api_description"] = api_description
        if tag_descriptions.get(module_name):
            meta["tag_description"] = tag_descriptions[module_name]

        chunks.append(
            {
                "service_code": service_code,
                "module_name": module_name,
                "doc_type": "OPENAPI",
                "section_key": section_key,
                "content_text": index_text,
                "metadata_json": json.dumps(meta, ensure_ascii=False),
                "content_hash": _sha256(index_text),
            }
        )

    return chunks


def build_service_overview_chunk(
    chunks: List[Dict[str, Any]], service_code: str = "mint-service"
) -> Optional[Dict[str, Any]]:
    """Bangun 1 chunk ringkasan service (API_INDEX <service_code>) dari semua chunk OpenAPI.

    Panggil sekali di pipelines/sqlserver_indexer.py setelah selesai loop semua file OpenAPI.
    """
    modules: Dict[str, List[Dict[str, Any]]] = {}
    module_meta: Dict[str, Dict[str, Any]] = {}
    total_method_counts: Dict[str, int] = {}
    source_files: List[str] = []

    for chunk in chunks:
        if chunk.get("doc_type") != "OPENAPI":
            continue
        try:
            meta = json.loads(chunk.get("metadata_json") or "{}")
        except (TypeError, json.JSONDecodeError):
            meta = {}

        kind = meta.get("kind")
        section_key = str(chunk.get("section_key") or "")
        module_name = str(chunk.get("module_name") or "general")

        if meta.get("source_file") and meta["source_file"] not in source_files:
            source_files.append(meta["source_file"])

        if kind == "service_overview":
            continue
        if kind == "api_index" or section_key.startswith("API_INDEX "):
            module_meta[module_name] = meta
            continue

        method = str(meta.get("http_method") or "").upper()
        path = str(meta.get("path") or section_key)
        summary = str(meta.get("summary") or meta.get("operation_id") or "")
        if method:
            total_method_counts[method] = total_method_counts.get(method, 0) + 1

        modules.setdefault(module_name, []).append(
            {
                "method": method,
                "path": path,
                "summary": summary,
            }
        )

    if not modules:
        return None

    total_endpoints = sum(len(items) for items in modules.values())
    total_count_summary = ", ".join(
        f"{count} {method}" for method, count in sorted(total_method_counts.items())
    )

    lines: List[str] = [
        f"## Ringkasan Service & Daftar Modul: {service_code}",
        f"- **Service:** `{service_code}`",
        f"- **Total Modul/Tag Terdokumentasi:** {len(modules)} modul ({', '.join(f'`{m}`' for m in sorted(modules.keys()))})",
        f"- **Total Endpoint Terdokumentasi:** {total_endpoints} endpoint ({total_count_summary})",
        f"- **Sumber OpenAPI:** {', '.join(f'`{f}`' for f in source_files)}",
        "",
        "### Fungsi Utama & Daftar Modul",
    ]

    for module_name in sorted(modules.keys()):
        entries = modules[module_name]
        meta = module_meta.get(module_name, {})
        base_path = meta.get("base_path") or _common_path_prefix(
            [e["path"] for e in entries]
        )
        m_counts: Dict[str, int] = {}
        for e in entries:
            if e["method"]:
                m_counts[e["method"]] = m_counts.get(e["method"], 0) + 1
        m_summary = ", ".join(
            f"{count} {method}" for method, count in sorted(m_counts.items())
        )

        lines.append(f"\n#### Modul `{module_name}`")
        lines.append(f"- **Base Path:** `{base_path}`")
        lines.append(f"- **Jumlah Endpoint:** {len(entries)} ({m_summary})")
        if meta.get("source_file"):
            lines.append(f"- **Source File:** `{meta['source_file']}`")
        if meta.get("api_title"):
            title = meta["api_title"]
            if meta.get("api_version"):
                title = f"{title} (v{meta['api_version']})"
            lines.append(f"- **Judul Spesifikasi:** {title}")
        if meta.get("tag_description"):
            lines.append(f"- **Fungsi Modul:** {meta['tag_description']}")
        elif meta.get("api_description"):
            lines.append(f"- **Deskripsi:** {meta['api_description']}")
        lines.append("- **Cakupan Endpoint:**")
        for idx, e in enumerate(entries, start=1):
            label = f"`{e['method']} {e['path']}`" if e["method"] else f"`{e['path']}`"
            suffix = f" — {e['summary']}" if e["summary"] else ""
            lines.append(f"  {idx}. {label}{suffix}")

    lines.append(
        f"\nCatatan: Ringkasan ini merupakan daftar resmi seluruh modul dan endpoint "
        f"pada service `{service_code}` yang ter-index dari OpenAPI saat ini."
    )

    overview_text = "\n".join(lines)
    overview_meta = {
        "kind": "service_overview",
        "service_code": service_code,
        "modules": sorted(modules.keys()),
        "module_count": len(modules),
        "endpoint_count": total_endpoints,
        "method_counts": total_method_counts,
        "source_files": source_files,
    }
    return {
        "service_code": service_code,
        "module_name": "overview",
        "doc_type": "OPENAPI",
        "section_key": f"API_INDEX {service_code}",
        "content_text": overview_text,
        "metadata_json": json.dumps(overview_meta, ensure_ascii=False),
        "content_hash": _sha256(overview_text),
    }
