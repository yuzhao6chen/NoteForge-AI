from pydantic import BaseModel
from pydantic import Field, field_validator
from typing import Optional


class ArticleCreate(BaseModel):
    title: str
    platform: str = "wechat"
    outline: str = ""
    content: str
    status: str = "draft"


class ArticleUpdate(BaseModel):
    title: Optional[str] = None
    platform: Optional[str] = None
    outline: Optional[str] = None
    content: Optional[str] = None
    status: Optional[str] = None
    change_note: str = "manual update"


class ArticleExportRequest(BaseModel):
    title: str = Field(default="untitled", max_length=200)
    content: str = Field(min_length=1)
    platform: str = "wechat"
    outline: str = ""
    status: str = "edited"


class ArticleSaveRequest(BaseModel):
    title: str = Field(default="untitled", min_length=1, max_length=200)
    content: str = Field(min_length=1)
    platform: str = "wechat"
    outline: str = ""
    status: str = "edited"
    change_note: str = Field(default="manual edit", max_length=255)
    expected_version_count: Optional[int] = Field(default=None, ge=0)

    @field_validator("title", "content")
    @classmethod
    def reject_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("标题和正文不能为空")
        return value


class ArticleRead(BaseModel):
    id: int
    title: str
    platform: str
    outline: str
    content: str
    status: str

    class Config:
        from_attributes = True
