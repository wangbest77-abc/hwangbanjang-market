#!/usr/bin/env python3
"""Fetch public market snapshots for the static Hwangbanjang Market PWA.

GitHub Pages cannot call Naver/KRX from the browser (no CORS). This script
runs in GitHub Actions and writes same-origin JSON the app can read.
"""
from __future__ import annotations

import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
KST = timezone(timedelta(hours=9))
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)
CTX = ssl.create_default_context()
MIN_TRADE_VALUE = 2_000_000_000  # 20억: ratio noise from tiny prints
TOP_N = 40


def now_kst() -> datetime:
    return datetime.now(KST)


def iso_kst(dt: datetime | None = None) -> str:
    return (dt or now_kst()).isoformat(timespec="seconds")


def ymd(dt: datetime | None = None) -> str:
    return (dt or now_kst()).strftime("%Y%m%d")


def dash_date(raw: str) -> str:
    raw = str(raw or "").replace("-", "")
    if len(raw) == 8 and raw.isdigit():
        return f"{raw[:4]}-{raw[4:6]}-{raw[6:]}"
    return str(raw or "")


def http(url: str, data: bytes | None = None, headers: dict | None = None, timeout: int = 25):
    h = {"User-Agent": UA, "Accept": "application/json,text/plain,*/*"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(req, context=CTX, timeout=timeout) as res:
        return res.read(), res.status


def get_json(url: str, headers: dict | None = None, retries: int = 2):
    last = None
    for attempt in range(retries + 1):
        try:
            body, _ = http(url, headers=headers)
            return json.loads(body.decode("utf-8"))
        except Exception as err:  # noqa: BLE001
            last = err
            time.sleep(0.6 * (attempt + 1))
    raise last


def post_form(url: str, payload: dict, headers: dict | None = None):
    body = urllib.parse.urlencode(payload).encode()
    h = {"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}
    if headers:
        h.update(headers)
    raw, status = http(url, data=body, headers=h)
    return raw, status


def num(value) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).replace(",", "").replace("%", "").strip()
    if not text or text in {"-", "N/A"}:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def load_previous(name: str) -> dict:
    path = DATA / name
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {}


def write_json(name: str, payload: dict) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def naver_trade_map() -> dict[str, dict]:
    """Naver full-market list as a trade-value backup when TradingView misses a name."""
    rows: dict[str, dict] = {}
    for market in ("KOSPI", "KOSDAQ"):
        start = 0
        while start < 2500:
            url = (
                "https://stock.naver.com/api/domestic/market/stock/default"
                f"?tradeType=KRX&marketType={market}&orderType=marketSum"
                f"&startIdx={start}&pageSize=100"
            )
            try:
                page = get_json(url, headers=naver_headers())
            except Exception:  # noqa: BLE001
                break
            if not isinstance(page, list) or not page:
                break
            for item in page:
                code = str(item.get("itemcode") or "")
                if not code:
                    continue
                rows[code] = {
                    "code": code,
                    "name": item.get("itemname") or code,
                    "price": num(item.get("nowPrice")),
                    "change": num(item.get("prevChangeRate")),
                    "cap": num(item.get("marketSum")),
                    "tradeValue": num(item.get("tradeAmount")),
                    "volume": num(item.get("tradeVolume")),
                    "market": market,
                }
            if len(page) < 100:
                break
            start += 100
            time.sleep(0.05)
    return rows


def merge_quotes(primary: dict[str, dict], backup: dict[str, dict]) -> dict[str, dict]:
    merged = dict(backup)
    for code, row in primary.items():
        base = merged.get(code, {})
        merged[code] = {
            "code": code,
            "name": row.get("name") or base.get("name") or code,
            "price": row.get("price") if row.get("price") is not None else base.get("price"),
            "change": row.get("change") if row.get("change") is not None else base.get("change"),
            "cap": row.get("cap") if row.get("cap") is not None else base.get("cap"),
            "tradeValue": row.get("tradeValue") if row.get("tradeValue") else base.get("tradeValue"),
            "volume": row.get("volume") if row.get("volume") is not None else base.get("volume"),
            "market": row.get("market") or base.get("market") or "",
        }
    return merged


def scan_korea() -> dict[str, dict]:
    """TradingView scanner: price, change, trading value for KRX stocks."""
    rows: dict[str, dict] = {}
    start = 0
    total = 1
    while start < total and start < 4000:
        payload = {
            "filter": [
                {"left": "type", "operation": "equal", "right": "stock"},
                {"left": "is_primary", "operation": "equal", "right": True},
            ],
            "columns": [
                "name",
                "description",
                "close",
                "change",
                "market_cap_basic",
                "Value.Traded",
                "volume",
                "indexes",
            ],
            "sort": {"sortBy": "Value.Traded", "sortOrder": "desc"},
            "options": {"lang": "ko"},
            "range": [start, start + 1000],
        }
        raw, _ = http(
            "https://scanner.tradingview.com/korea/scan",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "text/plain", "Accept": "application/json"},
        )
        body = json.loads(raw.decode("utf-8"))
        total = int(body.get("totalCount") or 0)
        page = body.get("data") or []
        for entry in page:
            symbol = entry.get("s") or ""
            cols = entry.get("d") or []
            ticker = (cols[0] if cols else "") or symbol.split(":")[-1]
            name = str(cols[1] or ticker)
            name = name.replace("보통주", "").replace("우선주", "").strip() or ticker
            membership = []
            indexes = cols[7] if len(cols) > 7 else None
            if isinstance(indexes, list):
                membership = [item.get("proname") for item in indexes if isinstance(item, dict)]
            market = "KOSDAQ" if "KRX:KOSDAQ" in membership else "KOSPI" if "KRX:KOSPI" in membership else ""
            rows[str(ticker)] = {
                "code": str(ticker),
                "name": name,
                "price": num(cols[2] if len(cols) > 2 else None),
                "change": num(cols[3] if len(cols) > 3 else None),
                "cap": num(cols[4] if len(cols) > 4 else None),
                "tradeValue": num(cols[5] if len(cols) > 5 else None),
                "volume": num(cols[6] if len(cols) > 6 else None),
                "market": market,
            }
        if len(page) < 1000:
            break
        start += 1000
    return rows


def naver_headers() -> dict:
    return {"Referer": "https://stock.naver.com/", "Origin": "https://stock.naver.com"}


def fetch_foreign_org(investor: str, page_size: int = 100) -> dict:
    url = (
        "https://stock.naver.com/api/domestic/market/trend/trendForeignOrg"
        f"?investorType={investor}&tradeType=KRX&marketType=ALL"
        f"&startIdx=0&pageSize={page_size}&periodType=DAY"
    )
    return get_json(url, headers=naver_headers())


def enrich_rank_rows(raw_rows: list, quotes: dict[str, dict], estimated_amount: bool) -> list[dict]:
    out = []
    for row in raw_rows or []:
        code = str(row.get("itemcode") or "")
        quote = quotes.get(code) or {}
        price = num(row.get("nowPrice")) or quote.get("price")
        change = num(row.get("prevChangeRate"))
        if change is None:
            change = quote.get("change")
        net_volume = num(row.get("accTradeVolume"))
        net_amount = num(row.get("accTradeAmount"))
        amount_estimated = False
        if (net_amount is None or net_amount == 0) and net_volume and price:
            net_amount = net_volume * price
            amount_estimated = True
        trade_value = quote.get("tradeValue")
        ratio = None
        if net_amount is not None and trade_value and trade_value > 0:
            ratio = net_amount / trade_value * 100
        if net_amount is None or net_amount <= 0:
            continue
        if not trade_value or trade_value < MIN_TRADE_VALUE:
            continue
        if ratio is not None and ratio > 100:
            # Net buy cannot exceed the day's turnover; skip broken joins.
            continue
        out.append(
            {
                "code": code,
                "name": row.get("itemname") or quote.get("name") or code,
                "market": quote.get("market") or "",
                "price": price,
                "change": change,
                "netAmount": round(net_amount),
                "netVolume": net_volume,
                "tradeValue": round(trade_value),
                "ratio": round(ratio, 2) if ratio is not None else None,
                "amountEstimated": amount_estimated or estimated_amount,
            }
        )
    out.sort(key=lambda item: (item.get("ratio") is None, -(item.get("ratio") or 0)))
    return out[:TOP_N]


def krx_net_purchases(invst: str, day: str) -> list[dict]:
    """KRX investor net-buy ranking. Anonymous access may be closed until 2026-12-25."""
    payload = {
        "bld": "dbms/MDC/STAT/standard/MDCSTAT02401",
        "locale": "ko_KR",
        "strtDd": day,
        "endDd": day,
        "mktId": "ALL",
        "invstTpCd": invst,
        "share": "1",
        "money": "1",
        "csvxls_isNo": "false",
    }
    raw, status = post_form(
        "https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd",
        payload,
        headers={
            "Referer": "https://data.krx.co.kr/contents/MDC/MDI/outerLoader/index.cmd?screenId=MDCSTAT024",
            "Origin": "https://data.krx.co.kr",
            "X-Requested-With": "XMLHttpRequest",
        },
    )
    text = raw.decode("utf-8", "replace").strip()
    if status != 200 or text in {"LOGOUT", ""} or text.startswith("<"):
        raise RuntimeError(f"KRX unavailable ({status}): {text[:80]}")
    body = json.loads(text)
    rows = body.get("output") or body.get("OutBlock_1") or body.get("block1") or []
    parsed = []
    for row in rows:
        code = str(row.get("ISU_SRT_CD") or row.get("ISU_CD") or "").strip()
        if not code:
            continue
        parsed.append(
            {
                "itemcode": code,
                "itemname": row.get("ISU_ABBRV") or row.get("ISU_NM") or code,
                "nowPrice": row.get("TDD_CLSPRC") or row.get("CLSPRC"),
                "prevChangeRate": row.get("FLUC_RT"),
                "accTradeVolume": row.get("NETBID_TRDVOL"),
                "accTradeAmount": row.get("NETBID_TRDVAL"),
                "dailyTradeVolume": row.get("ACC_TRDVOL"),
            }
        )
    return parsed


def recent_weekdays(count: int = 8) -> list[str]:
    days = []
    cursor = now_kst()
    while len(days) < count:
        if cursor.weekday() < 5:
            days.append(cursor.strftime("%Y%m%d"))
        cursor -= timedelta(days=1)
    return days


def build_investor_block(kind: str, quotes: dict[str, dict], previous: dict) -> dict:
    prev_block = ((previous.get("investors") or {}).get(kind)) or {}
    today = ymd()
    errors = []

    if kind == "foreign":
        try:
            body = fetch_foreign_org("FOREIGNER", 120)
            rows = ((body.get("sections") or {}).get("buyRankList")) or []
            if not rows:
                raise RuntimeError("외국인 순매수 목록이 비어 있습니다.")
            sample = rows[0]
            date = dash_date(sample.get("bizdateFrom") or today)
            estimated = bool(sample.get("estimated"))
            ranked = enrich_rank_rows(rows, quotes, estimated_amount=estimated)
            if not ranked:
                raise RuntimeError("거래대금 조건을 통과한 외국인 순매수 종목이 없습니다.")
            live = estimated or date == dash_date(today)
            return {
                "ok": True,
                "mode": "realtime" if live else "previous",
                "estimated": estimated,
                "date": date,
                "asOf": sample.get("toRankingAt") or iso_kst(),
                "source": "네이버페이 증권 외국인 순매수 · 거래대금 대비 비율",
                "note": "장중·장마감 직후에는 거래소 잠정치입니다. 정렬은 순매수금액÷거래대금입니다.",
                "rows": ranked,
            }
        except Exception as err:  # noqa: BLE001
            errors.append(str(err))

    invst = {"private": "3100", "pension": "6000"}.get(kind)
    if invst:
        for day in recent_weekdays():
            try:
                rows = krx_net_purchases(invst, day)
                ranked = enrich_rank_rows(rows, quotes, estimated_amount=False)
                if not ranked:
                    continue
                live = day == today and now_kst().hour < 18
                return {
                    "ok": True,
                    "mode": "realtime" if live else "previous",
                    "estimated": False,
                    "date": dash_date(day),
                    "asOf": iso_kst(),
                    "source": "KRX 투자자별 순매수상위 · 거래대금 대비 비율",
                    "note": "사모·연기금 종목별 확정치는 장 마감 뒤 제공됩니다. 정렬은 순매수금액÷거래대금입니다.",
                    "rows": ranked,
                }
            except Exception as err:  # noqa: BLE001
                errors.append(f"{day}: {err}")
                break  # login wall repeats for every date

    if prev_block.get("rows"):
        kept = dict(prev_block)
        kept["stale"] = True
        kept["error"] = "; ".join(errors)[:240]
        return kept

    label = {"private": "사모펀드", "pension": "연기금", "foreign": "외국인"}[kind]
    return {
        "ok": False,
        "mode": "unavailable",
        "estimated": False,
        "date": "",
        "asOf": iso_kst(),
        "source": "KRX" if kind != "foreign" else "네이버페이 증권",
        "note": (
            f"{label} 종목별 순매수를 아직 받지 못했습니다. "
            "KRX 통계는 현재 로그인 후에만 열리며, 2026-12-25부터 비로그인 조회가 다시 열릴 예정입니다."
            if kind != "foreign"
            else f"{label} 순매수를 불러오지 못했습니다."
        ),
        "error": "; ".join(errors)[:240],
        "rows": [],
    }


def news_link_domestic(office_id: str, article_id: str) -> str:
    return f"https://n.news.naver.com/article/{office_id}/{article_id}"


def collect_news() -> dict:
    domestic = []
    overseas = []
    errors = []
    try:
        body = get_json(
            "https://stock.naver.com/api/domestic/news/list?category=MAINNEWS&page=1&pageSize=20",
            headers=naver_headers(),
        )
        for item in body.get("articles") or []:
            office = str(item.get("officeId") or item.get("officeID") or "")
            aid = str(item.get("articleId") or item.get("articleID") or "")
            domestic.append(
                {
                    "title": item.get("title") or "",
                    "source": item.get("officeHname") or item.get("officeHName") or "네이버페이 증권",
                    "time": item.get("datetime") or "",
                    "category": "국내",
                    "summary": (item.get("subcontent") or "")[:140],
                    "url": news_link_domestic(office, aid) if office and aid else "https://stock.naver.com/news/mainnews",
                }
            )
    except Exception as err:  # noqa: BLE001
        errors.append(f"domestic main: {err}")

    try:
        body = get_json(
            "https://stock.naver.com/api/domestic/news/focus?sid=401&page=1&pageSize=12&date="
            + ymd()
            + "&enableFallback=true",
            headers=naver_headers(),
        )
        seen = {item["title"] for item in domestic}
        for item in body.get("articles") or []:
            title = item.get("title") or ""
            if not title or title in seen:
                continue
            office = str(item.get("officeID") or item.get("officeId") or "")
            aid = str(item.get("articleID") or item.get("articleId") or "")
            domestic.append(
                {
                    "title": title,
                    "source": item.get("officeHName") or item.get("officeHname") or "네이버페이 증권",
                    "time": item.get("datetime") or item.get("datetimeStr") or "",
                    "category": "국내 시황",
                    "summary": (item.get("subcontent") or "")[:140],
                    "url": news_link_domestic(office, aid) if office and aid else "https://stock.naver.com/news/section",
                }
            )
            seen.add(title)
    except Exception as err:  # noqa: BLE001
        errors.append(f"domestic focus: {err}")

    try:
        body = get_json(
            "https://stock.naver.com/api/foreign/news/v1/foreign?size=20",
            headers=naver_headers(),
        )
        for item in body.get("items") or []:
            aid = str(item.get("articleId") or "")
            overseas.append(
                {
                    "title": item.get("title") or "",
                    "source": item.get("officeName") or "해외",
                    "time": item.get("datetime") or "",
                    "category": "해외",
                    "summary": (item.get("subcontent") or "")[:140],
                    "url": f"https://stock.naver.com/news/worldnews/{aid}" if aid else "https://stock.naver.com/news/worldnews",
                }
            )
    except Exception as err:  # noqa: BLE001
        errors.append(f"overseas: {err}")

    return {
        "updatedAt": iso_kst(),
        "source": "네이버페이 증권",
        "domestic": domestic[:24],
        "overseas": overseas[:24],
        "errors": errors,
    }


def main() -> None:
    previous = load_previous("supply.json")
    quotes = {}
    quote_error = ""
    try:
        quotes = scan_korea()
    except Exception as err:  # noqa: BLE001
        quote_error = str(err)
    try:
        quotes = merge_quotes(quotes, naver_trade_map())
    except Exception as err:  # noqa: BLE001
        quote_error = (quote_error + "; " if quote_error else "") + str(err)

    investors = {
        "private": build_investor_block("private", quotes, previous),
        "pension": build_investor_block("pension", quotes, previous),
        "foreign": build_investor_block("foreign", quotes, previous),
    }
    supply = {
        "updatedAt": iso_kst(),
        "quoteCount": len(quotes),
        "quoteError": quote_error,
        "minTradeValue": MIN_TRADE_VALUE,
        "sort": "netAmount / tradeValue",
        "investors": investors,
    }
    news = collect_news()
    prev_news = load_previous("news.json")
    if not news["domestic"] and prev_news.get("domestic"):
        news["domestic"] = prev_news["domestic"]
        news["errors"].append("국내 뉴스 갱신 실패, 이전 목록 유지")
    if not news["overseas"] and prev_news.get("overseas"):
        news["overseas"] = prev_news["overseas"]
        news["errors"].append("해외 뉴스 갱신 실패, 이전 목록 유지")

    write_json("supply.json", supply)
    write_json("news.json", news)
    print(
        "supply",
        {key: (block.get("mode"), len(block.get("rows") or []), block.get("date")) for key, block in investors.items()},
    )
    print("news", len(news["domestic"]), len(news["overseas"]), news["errors"])


if __name__ == "__main__":
    main()
