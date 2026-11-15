"""Gemini adapter + Groq/Gemini blend strategies (all upstream calls mocked)."""
import asyncio, json, httpx, pytest
from unittest.mock import patch
from app.config import Settings
from app.providers.llm import *
run = asyncio.run


def S(**kw):
    return Settings(_env_file=None, **kw)


U=[{"role":"user","content":"hi"}]
def ok(text, model, pt=3, ct=2):
    return lambda req: httpx.Response(200, json={"model":model,"choices":[{"message":{"content":text}}],"usage":{"prompt_tokens":pt,"completion_tokens":ct}})
def code(c): return lambda req: httpx.Response(c, json={"error":"do-not-leak"})
def G(s,h): return GroqProvider(s, httpx.MockTransport(h))
def M(s,h): return GeminiProvider(s, httpx.MockTransport(h))
both = S(groq_api_key="gsk", gemini_api_key="gem")

def test_gemini_request_shape_and_result():
    seen={}
    def h(req):
        seen.update(url=str(req.url), auth=req.headers["authorization"], body=json.loads(req.read()))
        return ok("Hello from Gemini","models/gemini-3.8-flash")(req)
    r=run(M(both,h).generate("sys",U))
    assert seen["url"]=="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert seen["auth"]=="Bearer gem" and seen["body"]["reasoning_effort"]=="low" and seen["body"]["max_tokens"]==4096
    assert r.provider=="gemini" and r.model=="gemini-3.8-flash" and r.text=="Hello from Gemini"

def test_gemini_empty_effort_omitted_and_null_content_is_error():
    seen={}
    def h(req): seen.update(b=json.loads(req.read())); return httpx.Response(200,json={"choices":[{"message":{"content":None}}]})
    with pytest.raises(ProviderError) as e: run(M(S(gemini_api_key="k",gemini_reasoning_effort=""),h).generate("s",U))
    assert "reasoning_effort" not in seen["b"] and "no text" in str(e.value)

def test_errors_do_not_leak():
    for c in (401,429,500):
        with pytest.raises(ProviderError) as e: run(M(both,code(c)).generate("s",U))
        assert "do-not-leak" not in str(e.value) and "Gemini" in str(e.value)

def test_groq_unchanged():
    r=run(G(both,ok("yo","llama")).generate("s",U)); assert r.provider=="groq" and r.output_tokens==2

def blend(strategy, gh, mh, primary="groq"):
    ps=[G(both,gh), M(both,mh)]
    if primary=="gemini": ps.reverse()
    return BlendProvider(ps, strategy)

def test_failover_uses_primary_when_healthy():
    calls=[]
    def gh(req): calls.append("g"); return ok("from groq","llama")(req)
    def mh(req): calls.append("m"); return ok("from gemini","gemini-3.8-flash")(req)
    assert run(blend("failover",gh,mh).generate("s",U)).provider=="groq" and calls==["g"]

def test_failover_falls_back_on_429_and_timeout():
    assert run(blend("failover",code(429),ok("rescued","gemini-3.8-flash")).generate("s",U)).provider=="gemini"
    def to(req): raise httpx.ReadTimeout("slow")
    assert run(blend("failover",to,ok("rescued","gemini-3.8-flash")).generate("s",U)).text=="rescued"

def test_failover_both_fail_combines_without_leaking():
    with pytest.raises(ProviderError) as e: run(blend("failover",code(429),code(503)).generate("s",U))
    m=str(e.value); assert "Groq" in m and "Gemini" in m and "do-not-leak" not in m and e.value.status==502

def test_race_first_good_wins_and_skips_failed():
    assert run(blend("race",code(500),ok("g wins","gemini-3.8-flash")).generate("s",U)).provider=="gemini"
    r=run(blend("race",ok("a","llama"),ok("b","gemini-3.8-flash")).generate("s",U)); assert r.text in ("a","b")
    with pytest.raises(ProviderError): run(blend("race",code(500),code(500)).generate("s",U))

def test_synthesize_merges_and_sums_usage():
    bodies=[]
    def mh(req):
        b=json.loads(req.read()); bodies.append(b)
        txt="MERGED" if "<draft_1>" in b["messages"][0]["content"] else "gemini draft"
        return ok(txt,"gemini-3.8-flash",10,5)(req)
    r=run(blend("synthesize",ok("groq draft","llama",7,4),mh).generate("sys",U))
    assert r.text=="MERGED" and r.provider=="groq+gemini"
    assert "groq draft" in bodies[-1]["messages"][0]["content"] and "gemini draft" in bodies[-1]["messages"][0]["content"]
    assert r.input_tokens==7+10+10 and r.output_tokens==4+5+5 and len(r.model)<=64

def test_synthesize_degrades_gracefully():
    assert run(blend("synthesize",code(500),ok("only gemini","gemini-3.8-flash")).generate("s",U)).text=="only gemini"
    n={"i":0}
    def mh(req):
        n["i"]+=1
        return ok("draft b","gemini-3.8-flash")(req) if n["i"]==1 else code(500)(req)   # merge call fails
    assert run(blend("synthesize",ok("draft a","llama"),mh).generate("s",U)).text=="draft a"
    with pytest.raises(ProviderError): run(blend("synthesize",code(500),code(500)).generate("s",U))

def pick(**kw):
    with patch("app.providers.llm.get_settings", return_value=S(**kw)): return get_llm()
def test_get_llm_selection():
    assert isinstance(pick(),DemoProvider)
    assert isinstance(pick(groq_api_key="g"),GroqProvider)
    assert isinstance(pick(gemini_api_key="m"),GeminiProvider)
    b=pick(groq_api_key="g",gemini_api_key="m"); assert isinstance(b,BlendProvider) and [p.name for p in b.providers]==["groq","gemini"]
    b=pick(groq_api_key="g",gemini_api_key="m",llm_primary="gemini",llm_strategy="race"); assert [p.name for p in b.providers]==["gemini","groq"] and b.strategy=="race"
    assert isinstance(pick(groq_api_key="g",gemini_api_key="m",llm_mode="gemini"),GeminiProvider)
    assert isinstance(pick(groq_api_key="g",gemini_api_key="m",llm_mode="groq"),GroqProvider)
    assert isinstance(pick(llm_mode="gemini",groq_api_key="g"),DemoProvider)       # explicit mode never uses the other provider
    assert isinstance(pick(groq_api_key="g",openai_api_key="o"),GroqProvider)       # legacy precedence kept
    assert isinstance(pick(openai_api_key="o"),OpenAIProvider)

def test_provider_status():
    st={(x["provider"],x["kind"]):x["status"] for x in provider_status(both)}
    assert st[("groq","llm")]==st[("gemini","llm")]=="configured" and st[("blend","llm")]=="active"
    assert {(x["provider"],x["kind"]):x["status"] for x in provider_status(S(groq_api_key="g"))}[("blend","llm")]=="inactive"
