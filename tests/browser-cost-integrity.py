import json, re, sys, pathlib, hashlib
from decimal import Decimal
from playwright.sync_api import sync_playwright
P=pathlib.Path(sys.argv[1]).resolve()
# Independent fixed economic oracle, from the pinned historical implementation only;
# intentionally not fetched from the candidate's JavaScript.
plans={
"chatgpt":(25,1500,".05"),"claude":(25,1500,".05"),"chatgpt-plus":(20,None,None),
"chatgpt-pro100":(100,None,None),"chatgpt-pro200":(200,None,None),"claude-pro":(20,None,None),
"claude-max5":(100,None,None),"claude-max20":(200,None,None),"supergrok":(25,None,None),
"supergrok-heavy":(250,None,None),"copilot-prop":(39,7000,".01"),
"copilot-max":(100,20000,".01"),"copilot-b":(19,1900,".01"),"copilot-e":(60,3900,".01"),
"gemini-pro":(20,1000,None),"gemini-ultra5":(100,None,None),"gemini-ultra20":(200,25000,None)}
def monetary(s):
    z=re.fullmatch(r"\$([\d,]+(?:\.\d{1,2})?)(?:/月)?",s.strip())
    return Decimal(z.group(1).replace(",","")) if z else None
def unknown(s):return any(x in s for x in ("未知","未公開","待補","下限","至少","無法估算","無法確定","待確認","未確認","未驗證"))
def expected(plan,h,u):
    seat,inc,rate=plan;sub=Decimal(seat*h)
    if u==0 or inc is not None and u<=inc:return sub,Decimal(0),sub
    if inc is None or rate is None:return sub,None,None
    extra=Decimal(u-inc)*Decimal(rate)*h
    return sub,extra,sub+extra
cases=[(1,0),(1,1),(1,999),(1,1000),(1,1001),(1,1499),(1,1500),(1,1501),(1,1900),(1,1901),(2,3901),(1,7000),(1,7001),(10,10000),(5000,10000),(40,600)]
results=[]
with sync_playwright() as p:
    brow=p.chromium.launch(executable_path="/tmp/chromium",args=["--no-sandbox","--disable-dev-shm-usage"])
    for w in [390,1280]:
        page=brow.new_page(viewport={"width":w,"height":844})
        errs=[];blocked=[]
        page.on("pageerror",lambda e:errs.append(str(e)))
        page.route("**/*",lambda r:r.continue_() if r.request.url.startswith("file:") else (blocked.append(r.request.url),r.abort()))
        page.goto(P.as_uri(),wait_until="load")
        for h,u in cases:
            page.locator("#input-hc").fill(str(h));page.locator("#input-req").fill(str(u))
            vals=page.evaluate("() => Object.fromEntries([...document.querySelectorAll('[id]')].map(e=>[e.id,e.textContent.trim()]))")
            for key,plan in plans.items():
                sub,over,total=expected(plan,h,u)
                row={}
                for prefix,value in (("card-sub-",sub),("t2-sub-",sub),("card-over-",over),("t2-over-",over),("card-total-",total),("t2-total-",total)):
                    k=prefix+key;actual=vals[k]
                    # Unknown total must not present as a bare monetary total; unknown overage must be explicit.
                    ok=unknown(actual) and monetary(actual) is None if value is None else monetary(actual)==value
                    row[k]={"pass":ok,"actual":actual,"expected":"UNKNOWN" if value is None else str(value)}
                results.extend(dict(width=w,headcount=h,usage=u,field=k,**v) for k,v in row.items())
        results.append({"width":w,"field":"pageerrors","pass":not errs,"actual":errs,"expected":[]})
        # Existence of real controls and no external requests in isolated file render.
        results.append({"width":w,"field":"blocked_external","pass":not blocked,"actual":len(blocked),"expected":0})
        # Verify visible caveat, not a hidden string in script.
        body=page.locator("body").inner_text()
        results.append({"width":w,"field":"historical_note","pass":("歷史" in body and ("非" in body or "不" in body) and (re.search(r"即時.{0,4}報價",body) is not None or "現行" in body or "最新" in body)),"actual":"visible","expected":"historical-not-live caveat"})
        page.close()
    brow.close()
failed=[r for r in results if not r["pass"]]
print(json.dumps({"file_sha256":hashlib.sha256(P.read_bytes()).hexdigest(),"total":len(results),"passed":len(results)-len(failed),"failed":len(failed),"sample_failures":failed[:25],"all_failures":failed},ensure_ascii=False,indent=2))

