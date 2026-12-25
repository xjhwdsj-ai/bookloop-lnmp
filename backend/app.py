"""BookLoop API · 课业1（Docker Compose LNMP）。

一个刻意保持轻量的 Flask 后端：Nginx 负责静态资源和反向代理，
Python/Gunicorn 提供 JSON API，MySQL 保存书目与预订状态。
"""
from __future__ import annotations

import os
import socket
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

import pymysql
from flask import Flask, jsonify, request
from pymysql.cursors import DictCursor

app = Flask(__name__)
app.json.ensure_ascii = False
app.json.sort_keys = False

DB_HOST = os.getenv("DB_HOST", "mysql")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_NAME = os.getenv("DB_NAME", "bookloop")
DB_USER = os.getenv("DB_USER", "bookloop")
DB_PASSWORD = os.getenv("DB_PASSWORD", "LabBook_2026")

APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
REPOSITORY_URL = os.getenv("REPOSITORY_URL", "https://github.com/xjhwdsj-ai/bookloop-lnmp")

CATEGORIES = ["计算机", "文学", "社科", "艺术", "科普", "外语"]
CONDITIONS = ["全新", "九成新", "八成新", "七成新"]
COVER_BY_CATEGORY = {
    "计算机": "ink",
    "文学": "sunset",
    "社科": "ocean",
    "艺术": "plum",
    "科普": "moss",
    "外语": "teal",
}
SORT_SQL = {
    "newest": "created_at DESC, id DESC",
    "price_asc": "price ASC, id DESC",
    "price_desc": "price DESC, id DESC",
}
BOOK_COLUMNS = (
    "id, title, author, category, condition_label, price, original_price, "
    "owner_name, campus, description, cover, status, created_at, updated_at"
)


def db_connect(autocommit: bool = False) -> pymysql.Connection:
    return pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_NAME,
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=autocommit,
        connect_timeout=4,
        read_timeout=8,
        write_timeout=8,
    )


def serialize_book(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "author": row["author"],
        "category": row["category"],
        "condition": row["condition_label"],
        "price": float(row["price"]),
        "original_price": float(row["original_price"]) if row["original_price"] is not None else None,
        "owner_name": row["owner_name"],
        "campus": row["campus"],
        "description": row["description"],
        "cover": row["cover"],
        "status": row["status"],
        "created_at": row["created_at"].strftime("%Y-%m-%d %H:%M:%S") if row["created_at"] else None,
    }


def summary_from(cur) -> dict[str, Any]:
    cur.execute(
        """
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(status = 'available'), 0) AS available,
          COALESCE(SUM(status = 'reserved'), 0) AS reserved,
          COALESCE(SUM(CASE WHEN status = 'available' AND original_price IS NOT NULL
                            THEN GREATEST(original_price - price, 0) ELSE 0 END), 0) AS saved,
          COALESCE(ROUND(AVG(CASE WHEN status = 'available' THEN price END), 2), 0) AS avg_price
        FROM books
        """
    )
    row = cur.fetchone()
    return {
        "total": int(row["total"]),
        "available": int(row["available"]),
        "reserved": int(row["reserved"]),
        "saved": float(row["saved"]),
        "avg_price": float(row["avg_price"]),
    }


def category_counts_from(cur) -> list[dict[str, Any]]:
    cur.execute(
        "SELECT category, COUNT(*) AS total, COALESCE(SUM(status = 'available'), 0) AS available "
        "FROM books GROUP BY category"
    )
    raw = {row["category"]: row for row in cur.fetchall()}
    result = []
    for name in CATEGORIES:
        row = raw.get(name, {})
        result.append(
            {"name": name, "total": int(row.get("total", 0)), "available": int(row.get("available", 0))}
        )
    return result


def clean_text(data: dict[str, Any], key: str, label: str, low: int, high: int, errors: dict[str, str]) -> str:
    value = data.get(key)
    value = value.strip() if isinstance(value, str) else ""
    if len(value) < low:
        errors[key] = f"{label}至少需要 {low} 个字符"
    elif len(value) > high:
        errors[key] = f"{label}不能超过 {high} 个字符"
    return value


def parse_money(value: Any, label: str, errors: dict[str, str], field: str, required: bool = True):
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            errors[field] = f"请填写{label}"
        return None
    try:
        amount = Decimal(str(value).strip()).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        errors[field] = f"{label}应为数字"
        return None
    if not amount.is_finite() or amount < 0 or amount > Decimal("9999.99"):
        errors[field] = f"{label}需在 0–9999.99 之间"
        return None
    return amount


@app.after_request
def add_lab_headers(response):
    response.headers["X-App-Node"] = socket.gethostname()
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.errorhandler(pymysql.MySQLError)
def handle_database_error(error):
    app.logger.exception("MySQL error: %s", error)
    return jsonify({"error": "数据库暂时不可用，请稍后重试"}), 503


@app.get("/api/health")
def health():
    try:
        conn = db_connect(autocommit=True)
        with conn.cursor() as cur:
            cur.execute("SELECT 1 AS ok")
            cur.fetchone()
        conn.close()
        return jsonify({"status": "ok", "database": "up", "app": "BookLoop", "version": APP_VERSION})
    except pymysql.MySQLError:
        return jsonify({"status": "degraded", "database": "down"}), 503


@app.get("/api/meta")
def meta():
    return jsonify(
        {
            "name": "BookLoop 校园好书循环站",
            "version": APP_VERSION,
            "mode": "Docker Compose · LNMP",
            "mode_key": "lnmp",
            "stack": ["Linux", "Nginx", "MySQL", "Python / Flask"],
            "topology": [
                {"label": "Nginx", "value": "1 个反向代理与静态站点"},
                {"label": "MySQL", "value": "1 个实例 · 持久化卷"},
                {"label": "Python", "value": "Flask + Gunicorn"},
            ],
            "repository_url": REPOSITORY_URL,
        }
    )


@app.get("/api/books")
def list_books():
    keyword = request.args.get("keyword", "").strip()[:80]
    category = request.args.get("category", "").strip()
    sort = request.args.get("sort", "newest").strip()
    if category and category not in CATEGORIES:
        return jsonify({"error": "未知的分类"}), 400
    if sort not in SORT_SQL:
        sort = "newest"

    clauses: list[str] = []
    params: list[Any] = []
    if keyword:
        like = f"%{keyword}%"
        clauses.append("(title LIKE %s OR author LIKE %s OR description LIKE %s OR owner_name LIKE %s)")
        params.extend([like, like, like, like])
    if category:
        clauses.append("category = %s")
        params.append(category)
    where = (" WHERE " + " AND ".join(clauses)) if clauses else ""

    conn = db_connect(autocommit=True)
    try:
        with conn.cursor() as cur:
            cur.execute(f"SELECT {BOOK_COLUMNS} FROM books{where} ORDER BY {SORT_SQL[sort]} LIMIT 200", params)
            items = [serialize_book(row) for row in cur.fetchall()]
            summary = summary_from(cur)
            category_counts = category_counts_from(cur)
    finally:
        conn.close()

    return jsonify(
        {
            "items": items,
            "summary": summary,
            "category_counts": category_counts,
            "filters": {"keyword": keyword, "category": category, "sort": sort},
            "_routing": {"mode": "lnmp", "mysql_read": "mysql", "mysql_write": "mysql", "cache": "none"},
        }
    )


@app.post("/api/books")
def create_book():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "请求体必须是 JSON 对象"}), 400

    errors: dict[str, str] = {}
    title = clean_text(data, "title", "书名", 2, 80, errors)
    author = clean_text(data, "author", "作者", 2, 60, errors)
    owner_name = clean_text(data, "owner_name", "昵称", 2, 20, errors)
    campus = clean_text(data, "campus", "校区", 2, 20, errors)
    description = clean_text(data, "description", "图书介绍", 4, 300, errors)
    category = data.get("category", "")
    if category not in CATEGORIES:
        errors["category"] = "请选择有效的分类"
    condition = data.get("condition", "")
    if condition not in CONDITIONS:
        errors["condition"] = "请选择有效的成色"
    price = parse_money(data.get("price"), "循环价", errors, "price")
    original_price = parse_money(data.get("original_price"), "原价", errors, "original_price", required=False)
    if price is not None and original_price is not None and original_price < price:
        errors["original_price"] = "原价应不低于循环价"
    if errors:
        return jsonify({"error": "请检查标红的字段", "fields": errors}), 400

    cover = COVER_BY_CATEGORY.get(category, "forest")
    conn = db_connect(autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO books
                  (title, author, category, condition_label, price, original_price,
                   owner_name, campus, description, cover, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'available')
                """,
                (title, author, category, condition, price, original_price, owner_name, campus, description, cover),
            )
            book_id = cur.lastrowid
        conn.commit()
        with conn.cursor() as cur:
            cur.execute(f"SELECT {BOOK_COLUMNS} FROM books WHERE id = %s", (book_id,))
            book = serialize_book(cur.fetchone())
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return (
        jsonify(
            {
                "message": "上架成功",
                "book": book,
                "_routing": {"mode": "lnmp", "mysql_write": "mysql"},
            }
        ),
        201,
    )


def change_status(book_id: int, from_status: str, to_status: str, verb: str):
    conn = db_connect(autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE books SET status = %s WHERE id = %s AND status = %s",
                (to_status, book_id, from_status),
            )
            changed = cur.rowcount
        if not changed:
            conn.rollback()
            return jsonify({"error": "操作未完成：该书状态已变化或不存在"}), 409
        conn.commit()
        with conn.cursor() as cur:
            cur.execute(f"SELECT {BOOK_COLUMNS} FROM books WHERE id = %s", (book_id,))
            book = serialize_book(cur.fetchone())
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify(
        {
            "message": verb,
            "book": book,
            "_routing": {"mode": "lnmp", "mysql_write": "mysql"},
        }
    )


@app.post("/api/books/<int:book_id>/reserve")
def reserve_book(book_id: int):
    return change_status(book_id, "available", "reserved", "预订成功，记得在校园里完成这场好书接力")


@app.post("/api/books/<int:book_id>/release")
def release_book(book_id: int):
    return change_status(book_id, "reserved", "available", "已取消预订，这本书重新回到书架")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
