from pathlib import Path
from datetime import datetime
from functools import wraps
import json
import re
import shutil
from tempfile import NamedTemporaryFile
from threading import RLock
from typing import Optional
from app.core.config import settings
from app.core.errors import AppError


# FastAPI runs synchronous handlers in separate threads, each with its own tool.
_article_lock = RLock()


def _locked_article_io(method):
    @wraps(method)
    def locked(*args, **kwargs):
        with _article_lock:
            return method(*args, **kwargs)
    return locked


def _replace_text(path: Path, text: str) -> None:
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp_path = Path(tmp.name)
    try:
        temp_path.write_text(text, encoding="utf-8")
        temp_path.replace(path)
    finally:
        temp_path.unlink(missing_ok=True)


class LocalStorageTool:
    def __init__(self, base_dir: Optional[str] = None):
        self.base_dir = self._resolve_base_dir(base_dir)
        self.materials_dir = self.base_dir / "materials"
        self.articles_dir = self.base_dir / "articles"
        self.exports_dir = self.base_dir / "exports"
        self.agent_runs_dir = self.base_dir / "agent_runs"
        self.article_versions_dir = self.base_dir / "article_versions"
        self.profile_dir = self.base_dir / "profile"
        self.style_profile_path = self.profile_dir / "style_profile.json"

        for d in [
            self.materials_dir,
            self.articles_dir,
            self.exports_dir,
            self.agent_runs_dir,
            self.article_versions_dir,
            self.profile_dir,
        ]:
            d.mkdir(parents=True, exist_ok=True)

    def _resolve_base_dir(self, base_dir: Optional[str]) -> Path:
        configured = base_dir or settings.storage_dir
        path = Path(configured)
        if path.is_absolute():
            return path

        if base_dir is None and configured == "storage":
            return Path(__file__).resolve().parents[3] / "storage"

        return (Path.cwd() / path).resolve()

    def _now(self) -> str:
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    def _file_time(self) -> str:
        return datetime.now().strftime("%Y%m%d_%H%M%S_%f")

    def _safe_name(self, name: str) -> str:
        name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", name)
        return name.strip()[:60].rstrip(" .") or "untitled"

    def _frontmatter(self, metadata: dict) -> str:
        lines = ["---"]
        for key, value in metadata.items():
            if isinstance(value, list):
                value = ", ".join(map(str, value))
            lines.append(f"{key}: {' '.join(str(value).splitlines())}")
        lines.append("---")
        return "\n".join(lines)

    def _read_json(self, path: Path) -> dict:
        if not path.exists():
            return {}
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}

    def _strip_frontmatter(self, text: str) -> str:
        if not text.startswith("---\n"):
            return text
        end = text.find("\n---\n", 4)
        if end == -1:
            return text
        return text[end + 5:].removeprefix("\n")

    def _article_body_from_markdown(self, text: str, outline: str = "") -> str:
        body = self._strip_frontmatter(text)
        if outline:
            outline = outline.replace("\r\n", "\n")
            body = body.removeprefix(f"## 文章大纲\n\n{outline}\n\n")
        marker = "## 正文\n\n"
        if body.startswith("## 文章大纲\n\n") and f"\n{marker}" in body:
            return body.split(f"\n{marker}", 1)[1]
        return body.removeprefix(marker)

    def _article_preview(self, body: str, limit: int = 180) -> str:
        compact = re.sub(r"\s+", " ", body).strip()
        if len(compact) <= limit:
            return compact
        return compact[:limit].rstrip() + "..."

    def _resolve_existing_file(self, base_dir: Path, item_id: str, suffix: str) -> Path:
        if not item_id or item_id in {".", ".."} or re.search(r"[\\/:\x00-\x1f]", item_id):
            raise FileNotFoundError("Invalid storage id")
        path = (base_dir / f"{item_id}{suffix}").resolve()
        try:
            path.relative_to(base_dir.resolve())
        except ValueError as exc:
            raise FileNotFoundError(f"Invalid storage id: {item_id}") from exc
        if not path.is_file():
            raise FileNotFoundError(f"Storage item not found: {item_id}")
        return path

    def _resolve_item_dir(self, base_dir: Path, item_id: str) -> Path:
        path = (base_dir / item_id).resolve()
        try:
            path.relative_to(base_dir.resolve())
        except ValueError as exc:
            raise FileNotFoundError(f"Invalid storage id: {item_id}") from exc
        return path

    def _build_article_markdown(self, metadata: dict, content: str, outline: str = "") -> str:
        md = self._frontmatter(metadata)
        if outline:
            md += "\n\n## 文章大纲\n\n"
            md += outline
        md += "\n\n## 正文\n\n"
        md += content
        return md.replace("\r\n", "\n")

    def save_material(
        self,
        title: str,
        content: str,
        source_type: str = "idea",
        source_name: str = "",
        tags: str = "",
        summary: str = "",
    ) -> dict:
        material_id = f"{self._file_time()}_{self._safe_name(title)}"
        md_path = self.materials_dir / f"{material_id}.md"
        meta_path = self.materials_dir / f"{material_id}.meta.json"

        metadata = {
            "id": material_id,
            "title": title,
            "source_type": source_type,
            "source_name": source_name,
            "tags": tags,
            "summary": summary,
            "created_at": self._now(),
        }

        md = self._frontmatter(metadata) + "\n\n" + content.replace("\r\n", "\n")
        md_path.write_text(md, encoding="utf-8")
        meta_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")

        return {
            "id": material_id,
            "path": str(md_path),
            "meta_path": str(meta_path),
        }

    @_locked_article_io
    def save_article(
        self,
        title: str,
        content: str,
        platform: str = "wechat",
        outline: str = "",
        status: str = "draft",
    ) -> dict:
        article_id = f"{self._file_time()}_{self._safe_name(title)}"
        md_path = self.articles_dir / f"{article_id}.md"
        meta_path = self.articles_dir / f"{article_id}.meta.json"

        metadata = {
            "id": article_id,
            "title": title,
            "platform": platform,
            "status": status,
            "created_at": self._now(),
            "updated_at": self._now(),
        }

        md = self._build_article_markdown(metadata, content, outline)

        md_path.write_text(md, encoding="utf-8")
        meta_path.write_text(
            json.dumps({**metadata, "outline": outline}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        version = self._save_article_version(
            article_id=article_id,
            title=title,
            content=content,
            platform=platform,
            outline=outline,
            status=status,
            change_note="初始草稿",
        )

        return {
            "id": article_id,
            "path": str(md_path),
            "meta_path": str(meta_path),
            "version": version,
        }

    def save_agent_run(self, task_type: str, input_data: dict, output_data: dict) -> dict:
        run_id = f"{self._file_time()}_{self._safe_name(task_type)}"
        path = self.agent_runs_dir / f"{run_id}.json"

        data = {
            "id": run_id,
            "task_type": task_type,
            "created_at": self._now(),
            "input": input_data,
            "output": output_data,
        }

        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

        return {
            "id": run_id,
            "path": str(path),
        }

    @_locked_article_io
    def export_article(self, article_id: str) -> dict:
        source_path = self._resolve_existing_file(self.articles_dir, article_id, ".md")

        export_path = self.exports_dir / f"{article_id}.md"
        shutil.copyfile(source_path, export_path)

        return {
            "id": article_id,
            "path": str(export_path),
        }

    def export_article_content(
        self,
        article_id: str,
        title: str,
        content: str,
        platform: str = "wechat",
        outline: str = "",
        status: str = "edited",
    ) -> dict:
        if re.search(r"[\\/:\x00-\x1f]", article_id):
            raise AppError("文章标识无效", code="invalid_article_id", status_code=400)
        export_id = f"{article_id}_edited_{self._file_time()}"
        export_path = self.exports_dir / f"{export_id}.md"

        metadata = {
            "id": export_id,
            "source_article_id": article_id,
            "title": title,
            "platform": platform,
            "status": status,
            "created_at": self._now(),
        }

        md = self._build_article_markdown(metadata, content, outline)

        export_path.write_text(md, encoding="utf-8")

        return {
            "id": export_id,
            "path": str(export_path),
        }

    def read_style_profile(self) -> dict:
        data = self._read_json(self.style_profile_path)
        if data:
            return {
                "profile": data.get("profile", {}),
                "updated_at": data.get("updated_at", ""),
                "sample_count": data.get("sample_count", 0),
                "last_source": data.get("last_source", {}),
                "path": str(self.style_profile_path),
            }

        return {
            "profile": {},
            "updated_at": "",
            "sample_count": 0,
            "last_source": {},
            "path": str(self.style_profile_path),
        }

    def save_style_profile(self, profile: dict, last_source: Optional[dict] = None) -> dict:
        current = self.read_style_profile()
        data = {
            "profile": profile,
            "updated_at": self._now(),
            "sample_count": int(current.get("sample_count", 0)) + 1,
            "last_source": last_source or {},
        }

        self.style_profile_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        return {
            **data,
            "path": str(self.style_profile_path),
        }

    def reset_style_profile(self) -> dict:
        if self.style_profile_path.exists():
            self.style_profile_path.unlink()
        return self.read_style_profile()

    @_locked_article_io
    def list_articles(self) -> list[dict]:
        items = []
        for path in sorted(self.articles_dir.glob("*.md"), reverse=True):
            metadata = self._read_json(path.with_suffix(".meta.json"))
            text = path.read_text(encoding="utf-8")
            items.append({
                "id": path.stem,
                "title": metadata.get("title", path.stem),
                "platform": metadata.get("platform", "wechat"),
                "status": metadata.get("status", "draft"),
                "created_at": metadata.get("created_at", ""),
                "updated_at": metadata.get("updated_at", metadata.get("created_at", "")),
                "preview": self._article_preview(self._article_body_from_markdown(text, metadata.get("outline", ""))),
                "version_count": self._version_count(path.stem),
                "path": str(path),
            })
        return sorted(items, key=lambda item: item["updated_at"], reverse=True)

    def list_materials(self) -> list[dict]:
        items = []
        for path in sorted(self.materials_dir.glob("*.md"), reverse=True):
            metadata = self._read_json(path.with_suffix(".meta.json"))
            text = path.read_text(encoding="utf-8")
            items.append({
                "id": path.stem,
                "title": metadata.get("title", path.stem),
                "source_type": metadata.get("source_type", "idea"),
                "source_name": metadata.get("source_name", ""),
                "summary": metadata.get("summary", ""),
                "created_at": metadata.get("created_at", ""),
                "preview": re.sub(r"\s+", " ", self._strip_frontmatter(text)).strip()[:180],
                "path": str(path),
            })
        return items

    @_locked_article_io
    def read_article(self, article_id: str) -> dict:
        path = self._resolve_existing_file(self.articles_dir, article_id, ".md")
        metadata = self._read_json(path.with_suffix(".meta.json"))
        raw_content = path.read_text(encoding="utf-8")
        body_content = self._article_body_from_markdown(raw_content, metadata.get("outline", ""))
        return {
            "id": article_id,
            "title": metadata.get("title", article_id),
            "platform": metadata.get("platform", "wechat"),
            "outline": metadata.get("outline", ""),
            "status": metadata.get("status", "draft"),
            "created_at": metadata.get("created_at", ""),
            "updated_at": metadata.get("updated_at", metadata.get("created_at", "")),
            "content": raw_content,
            "body_content": body_content,
            "preview": self._article_preview(body_content),
            "version_count": self._version_count(article_id),
            "path": str(path),
            "metadata": metadata,
        }

    def read_material(self, material_id: str) -> dict:
        path = self._resolve_existing_file(self.materials_dir, material_id, ".md")
        metadata = self._read_json(path.with_suffix(".meta.json"))
        raw_content = path.read_text(encoding="utf-8")
        return {
            "id": material_id,
            "title": metadata.get("title", material_id),
            "source_type": metadata.get("source_type", "idea"),
            "source_name": metadata.get("source_name", ""),
            "summary": metadata.get("summary", ""),
            "created_at": metadata.get("created_at", ""),
            "content": raw_content,
            "body_content": self._strip_frontmatter(raw_content),
            "preview": re.sub(r"\s+", " ", self._strip_frontmatter(raw_content)).strip()[:180],
            "path": str(path),
            "metadata": metadata,
        }

    @_locked_article_io
    def update_article(
        self,
        article_id: str,
        title: str,
        content: str,
        platform: str = "wechat",
        outline: str = "",
        status: str = "edited",
        change_note: str = "manual edit",
        expected_version_count: Optional[int] = None,
    ) -> dict:
        current = self.read_article(article_id)
        if expected_version_count is not None and current["version_count"] != expected_version_count:
            raise AppError(
                "文章已有新版本，本次修改未保存。",
                status_code=409,
                code="article_version_conflict",
                hint="请先复制当前修改，再到作品库刷新并合并。",
            )
        md_path = Path(current["path"])
        meta_path = md_path.with_suffix(".meta.json")
        if not current["version_count"]:
            # Keep the original of articles created before versioning was available.
            self._save_article_version(
                article_id=article_id,
                title=current["title"],
                content=current["body_content"],
                platform=current["platform"],
                outline=current["outline"],
                status=current["status"],
                change_note="原始存档",
            )

        metadata = {
            "id": article_id,
            "title": title,
            "platform": platform,
            "status": status,
            "created_at": current["created_at"] or self._now(),
            "updated_at": self._now(),
        }

        version = self._save_article_version(
            article_id=article_id,
            title=title,
            content=content,
            platform=platform,
            outline=outline,
            status=status,
            change_note=change_note,
        )
        try:
            _replace_text(md_path, self._build_article_markdown(metadata, content, outline))
            try:
                _replace_text(meta_path, json.dumps({**metadata, "outline": outline}, ensure_ascii=False, indent=2))
            except OSError:
                _replace_text(md_path, current["content"])
                raise
        except OSError:
            Path(version["meta_path"]).unlink(missing_ok=True)
            Path(version["path"]).unlink(missing_ok=True)
            raise

        return {
            **self.read_article(article_id),
            "saved_version": version,
        }

    @_locked_article_io
    def list_article_versions(self, article_id: str) -> list[dict]:
        self._resolve_existing_file(self.articles_dir, article_id, ".md")
        version_dir = self._resolve_item_dir(self.article_versions_dir, article_id)
        versions = []
        for path in version_dir.glob("*.meta.json"):
            metadata = self._read_json(path)
            if not metadata.get("version_no"):
                continue
            content_path = path.with_suffix("").with_suffix(".md")
            versions.append({
                **metadata,
                "path": str(content_path),
            })
        return sorted(versions, key=lambda version: version["version_no"], reverse=True)

    @_locked_article_io
    def read_article_version(self, article_id: str, version_no: int) -> dict:
        self._resolve_existing_file(self.articles_dir, article_id, ".md")
        version_dir = self._resolve_item_dir(self.article_versions_dir, article_id)
        for path in version_dir.glob(f"v{version_no:03d}_*.meta.json"):
            metadata = self._read_json(path)
            if int(metadata.get("version_no", 0)) != version_no:
                continue
            content_path = path.with_suffix("").with_suffix(".md")
            if not content_path.exists():
                raise FileNotFoundError(f"Article version content not found: {version_no}")
            raw_content = content_path.read_text(encoding="utf-8")
            return {
                **metadata,
                "content": raw_content,
                "body_content": self._article_body_from_markdown(raw_content, metadata.get("outline", "")),
                "path": str(content_path),
            }
        raise FileNotFoundError(f"Article version not found: {version_no}")

    def _version_count(self, article_id: str) -> int:
        version_dir = self._resolve_item_dir(self.article_versions_dir, article_id)
        if not version_dir.exists():
            return 0
        return len(list(version_dir.glob("*.meta.json")))

    def _save_article_version(
        self,
        article_id: str,
        title: str,
        content: str,
        platform: str,
        outline: str,
        status: str,
        change_note: str,
    ) -> dict:
        version_dir = self._resolve_item_dir(self.article_versions_dir, article_id)
        version_dir.mkdir(parents=True, exist_ok=True)
        numbers = (
            int(match[1]) for path in version_dir.glob("v*.meta.json")
            if (match := re.match(r"v(\d+)_", path.name))
        )
        version_no = max(numbers, default=0) + 1
        version_id = f"v{version_no:03d}_{self._file_time()}"
        md_path = version_dir / f"{version_id}.md"
        meta_path = version_dir / f"{version_id}.meta.json"

        metadata = {
            "article_id": article_id,
            "version_id": version_id,
            "version_no": version_no,
            "title": title,
            "platform": platform,
            "status": status,
            "change_note": change_note,
            "created_at": self._now(),
        }

        version_md = self._build_article_markdown(metadata, content, outline)
        snapshot = {**metadata, "outline": outline, "preview": self._article_preview(content)}
        _replace_text(md_path, version_md)
        try:
            _replace_text(meta_path, json.dumps(snapshot, ensure_ascii=False, indent=2))
        except OSError:
            md_path.unlink(missing_ok=True)
            raise

        return {
            **metadata,
            "outline": outline,
            "path": str(md_path),
            "meta_path": str(meta_path),
        }
