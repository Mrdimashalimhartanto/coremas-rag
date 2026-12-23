import argparse
import json
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from api.retriever import hybrid_search

PROJECT_ROOT = Path(__file__).resolve().parent.parent
GOLDEN_QA_DIR = PROJECT_ROOT / "inputs" / "mint-service" / "golden-qa"


def golden_qa_path(dataset_dir: str, ext: str) -> Path:
    """Path file dataset Golden QA: <dataset>/<json|jsonl>/<dataset>.<ext>."""
    return GOLDEN_QA_DIR / dataset_dir / ext / f"{dataset_dir}.{ext}"

DEFAULT_TOP_K = 5
DEFAULT_MIN_CONFIDENCE_SCORE = 0.25
ALL_DATASET = "all"


@dataclass(frozen=True)
class Dataset:
    name: str
    qa_path: Path
    module: str
    description: str


DATASETS: Dict[str, Dataset] = {
    "branch": Dataset(
        name="branch",
        qa_path=golden_qa_path("branch_rag", "jsonl"),
        module="branch",
        description="Branch API (BranchController)",
    ),
    "handover": Dataset(
        name="handover",
        qa_path=golden_qa_path("handover_rag", "jsonl"),
        module="handover",
        description="Branch Handover API (HandoverController)",
    ),
}


@dataclass
class ItemResult:
    id: str
    question: str
    passed: bool
    detail: str
    top_score: float
    top_section: Optional[str]
    missing_keywords: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "question": self.question,
            "passed": self.passed,
            "detail": self.detail,
            "top_score": self.top_score,
            "top_section": self.top_section,
            "missing_keywords": self.missing_keywords,
        }


@dataclass
class DatasetResult:
    dataset: Dataset
    items: List[ItemResult]
    duration_seconds: float

    @property
    def total(self) -> int:
        return len(self.items)

    @property
    def passed(self) -> int:
        return sum(1 for item in self.items if item.passed)

    @property
    def failed(self) -> int:
        return self.total - self.passed

    def to_dict(self) -> Dict[str, Any]:
        return {
            "dataset": self.dataset.name,
            "description": self.dataset.description,
            "module": self.dataset.module,
            "qa_path": str(self.dataset.qa_path),
            "total": self.total,
            "passed": self.passed,
            "failed": self.failed,
            "duration_seconds": round(self.duration_seconds, 4),
            "items": [item.to_dict() for item in self.items],
        }


def load_golden_qa(qa_path: Path) -> List[Dict[str, Any]]:
    """Membaca golden QA berformat JSONL (1 objek JSON per baris) dan memvalidasi field wajibnya."""
    if not qa_path.exists():
        raise FileNotFoundError(f"File Golden QA tidak ditemukan: {qa_path}")

    items: List[Dict[str, Any]] = []
    seen_ids = set()

    for line_no, raw_line in enumerate(
        qa_path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        line = raw_line.strip()
        if not line:
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{qa_path}:{line_no}: JSON tidak valid: {exc}") from exc

        if not isinstance(item, dict):
            raise ValueError(f"{qa_path}:{line_no}: setiap baris harus berupa objek JSON")

        for field_name in ("id", "question", "answer"):
            if not item.get(field_name):
                raise ValueError(
                    f"{qa_path}:{line_no}: field '{field_name}' wajib ada dan tidak boleh kosong"
                )

        if item["id"] in seen_ids:
            raise ValueError(f"{qa_path}:{line_no}: id duplikat '{item['id']}'")
        seen_ids.add(item["id"])

        if "should_refuse" in item and not isinstance(item["should_refuse"], bool):
            raise ValueError(
                f"{qa_path}:{line_no}: field 'should_refuse' harus bertipe boolean"
            )

        expected_keywords = item.get("expected_keywords")
        if expected_keywords is not None:
            if not isinstance(expected_keywords, list) or not all(
                isinstance(keyword, str) and keyword.strip()
                for keyword in expected_keywords
            ):
                raise ValueError(
                    f"{qa_path}:{line_no}: field 'expected_keywords' harus berupa list string tidak kosong"
                )

        items.append(item)

    if not items:
        raise ValueError(f"Golden QA kosong: {qa_path}")
    return items


def resolve_datasets(names: Sequence[str]) -> List[Dataset]:
    """Mengubah nama dataset dari CLI menjadi daftar Dataset tanpa duplikasi."""
    requested = list(names) if names else [ALL_DATASET]
    resolved: List[Dataset] = []
    seen = set()

    for raw_name in requested:
        name = raw_name.strip().lower()
        if name in ("all", "semua"):
            candidates = list(DATASETS.values())
        elif name in DATASETS:
            candidates = [DATASETS[name]]
        else:
            available = ", ".join([*DATASETS.keys(), ALL_DATASET])
            raise ValueError(
                f"Dataset tidak dikenal: '{raw_name}'. Pilihan dataset: {available}"
            )

        for dataset in candidates:
            if dataset.name not in seen:
                resolved.append(dataset)
                seen.add(dataset.name)

    return resolved


def evaluate_item(
    item: Dict[str, Any],
    dataset: Dataset,
    top_k: int,
    min_score: float,
) -> ItemResult:
    question = item["question"]
    module_name = item.get("module") or dataset.module
    hits = hybrid_search(question, module_name=module_name, top_k=top_k)

    combined = " ".join(
        hit["content_text"] + " " + hit["section_key"] for hit in hits
    ).lower()
    top_score = hits[0]["score"] if hits else 0.0
    top_section = hits[0]["section_key"] if hits else None

    should_refuse = bool(item.get("should_refuse", False))
    if should_refuse:
        passed = (not hits) or top_score < min_score
        detail = f"should_refuse, top_score={top_score}"
        missing: List[str] = []
    else:
        expected_keywords = item.get("expected_keywords") or []
        if not expected_keywords:
            raise ValueError(
                f"{item['id']}: expected_keywords wajib ada untuk pertanyaan yang harus dijawab"
            )
        missing = [
            keyword for keyword in expected_keywords if keyword.lower() not in combined
        ]
        passed = not missing
        detail = (
            f"missing={missing}"
            if missing
            else f"keywords={len(expected_keywords)}/{len(expected_keywords)}"
        )

    return ItemResult(
        id=item["id"],
        question=question,
        passed=passed,
        detail=detail,
        top_score=top_score,
        top_section=top_section,
        missing_keywords=missing,
    )


def run_dataset(
    dataset: Dataset,
    top_k: int,
    min_score: float,
    verbose: bool = False,
) -> DatasetResult:
    print(f"\n=== DATASET: {dataset.name} ({dataset.description}) ===")
    print(f"File   : {dataset.qa_path}")
    print(f"Module : {dataset.module} | top_k={top_k} | min_score={min_score}")

    started_at = time.perf_counter()
    items = load_golden_qa(dataset.qa_path)
    results: List[ItemResult] = []

    for item in items:
        result = evaluate_item(item, dataset, top_k=top_k, min_score=min_score)
        results.append(result)

        status = "PASS" if result.passed else "FAIL"
        suffix = ""
        if verbose:
            suffix = f" | top={result.top_score} section={result.top_section}"
        print(
            f"[{status}] {result.id} - {result.question} "
            f"({result.detail}){suffix}"
        )

    duration_seconds = time.perf_counter() - started_at
    dataset_result = DatasetResult(
        dataset=dataset,
        items=results,
        duration_seconds=duration_seconds,
    )
    print(
        f"Summary [{dataset.name}]: {dataset_result.passed}/{dataset_result.total} "
        f"passed, {dataset_result.failed} failed ({duration_seconds:.2f}s)."
    )
    return dataset_result


def write_json_report(
    report_path: Path,
    results: Sequence[DatasetResult],
    top_k: int,
    min_score: float,
    all_passed: bool,
) -> None:
    total_items = sum(result.total for result in results)
    total_passed = sum(result.passed for result in results)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "top_k": top_k,
        "min_score": min_score,
        "passed": all_passed,
        "total": total_items,
        "passed_items": total_passed,
        "failed_items": total_items - total_passed,
        "datasets": [result.to_dict() for result in results],
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"\nJSON report ditulis ke: {report_path}")


def run_eval(
    datasets: Optional[Sequence[Dataset]] = None,
    top_k: int = DEFAULT_TOP_K,
    min_score: float = DEFAULT_MIN_CONFIDENCE_SCORE,
    json_report: Optional[Path] = None,
    verbose: bool = False,
) -> bool:
    selected_datasets = list(datasets) if datasets else list(DATASETS.values())

    results = [
        run_dataset(
            dataset,
            top_k=top_k,
            min_score=min_score,
            verbose=verbose,
        )
        for dataset in selected_datasets
    ]

    total_items = sum(result.total for result in results)
    total_passed = sum(result.passed for result in results)
    total_failed = total_items - total_passed
    all_passed = total_failed == 0

    print("\n=== OVERALL SUMMARY ===")
    for result in results:
        print(
            f"{result.dataset.name:<10}: {result.passed}/{result.total} passed "
            f"({result.failed} failed)"
        )
    print(f"{'TOTAL':<10}: {total_passed}/{total_items} passed ({total_failed} failed)")
    print(f"Result    : {'PASS' if all_passed else 'FAIL'}")

    if json_report is not None:
        write_json_report(
            json_report,
            results=results,
            top_k=top_k,
            min_score=min_score,
            all_passed=all_passed,
        )

    return all_passed


def build_parser() -> argparse.ArgumentParser:
    available = ", ".join([*DATASETS.keys(), ALL_DATASET])
    parser = argparse.ArgumentParser(
        description=(
            "Evaluasi retrieval Golden QA Core Emas Mint Service. "
            "Tanpa argumen dataset, semua dataset akan dijalankan."
        )
    )
    parser.add_argument(
        "datasets",
        nargs="*",
        metavar="DATASET",
        help=f"Dataset yang dievaluasi: {available}. Default: {ALL_DATASET}.",
    )
    parser.add_argument(
        "--top-k",
        type=int,
        default=DEFAULT_TOP_K,
        help=f"Jumlah chunk yang diambil dari retrieval (default: {DEFAULT_TOP_K}).",
    )
    parser.add_argument(
        "--min-score",
        type=float,
        default=DEFAULT_MIN_CONFIDENCE_SCORE,
        help=(
            "Ambang skor minimum untuk pertanyaan should_refuse "
            f"(default: {DEFAULT_MIN_CONFIDENCE_SCORE})."
        ),
    )
    parser.add_argument(
        "--json-report",
        type=Path,
        default=None,
        help="Path opsional untuk menyimpan hasil evaluasi dalam format JSON.",
    )
    parser.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        help="Tampilkan top score dan section_key retrieval tiap pertanyaan.",
    )
    parser.add_argument(
        "--list-datasets",
        action="store_true",
        help="Tampilkan daftar dataset yang tersedia lalu keluar.",
    )
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.list_datasets:
        for dataset in DATASETS.values():
            print(
                f"{dataset.name:<10} | module={dataset.module:<8} | "
                f"{dataset.qa_path} | {dataset.description}"
            )
        return 0

    if args.top_k < 1:
        parser.error("--top-k harus >= 1")
    if args.min_score < 0:
        parser.error("--min-score tidak boleh negatif")

    try:
        datasets = resolve_datasets(args.datasets)
        all_passed = run_eval(
            datasets=datasets,
            top_k=args.top_k,
            min_score=args.min_score,
            json_report=args.json_report,
            verbose=args.verbose,
        )
    except (FileNotFoundError, ValueError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    return 0 if all_passed else 1


if __name__ == "__main__":
    sys.exit(main())
