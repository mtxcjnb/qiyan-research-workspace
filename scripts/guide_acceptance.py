"""Local UI regression. Requires Python Playwright and an installed Chromium browser.
Start the app, then run python scripts/guide_acceptance.py (default browser: Edge).
The browser context is isolated. Only the labelled live check contacts Crossref.
"""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv("QIYAN_TEST_URL", "http://127.0.0.1:4173")
ROOT = Path(__file__).resolve().parents[1]


def run(browser):
    ctx = browser.new_context(viewport={"width": 1366, "height": 840}, reduced_motion="reduce")
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    find = page.locator
    flow = find("#direction-flow")

    def control(action):
        return flow.locator(f'[data-flow="{action}"]')

    def value(name):
        return flow.locator(f'[data-value="{name}"]')

    def open_page(route):
        page.goto(BASE + "/#" + route)
        expect(find("#breadcrumb-current")).not_to_have_text("")

    def guide():
        find("#guide-toggle").press("Enter")
        expect(find("#task-guide")).to_be_visible()
        expect(find(".guide-task")).to_contain_text("完成后得到")

    def screenshot(name):
        if os.getenv("QIYAN_QA_SCREENSHOTS"):
            page.screenshot(path=ROOT / "artifacts" / name)

    open_page("reading")
    expect(find("#paper-body")).to_be_visible()
    find('[data-r-action="next-section"]').click()
    text = find("#paper-body").inner_text()
    find('[data-r-action="analyze-reading"]').click()
    find("#reading-answer").fill("我想先在同一数据划分下比较两种方法。")
    find("#reading-unresolved").fill("为什么改变训练集大小会影响比较？")
    guide()
    expect(find("#task-guide-title")).to_contain_text("阅读空间")
    find("[data-next]").press("Enter")
    expect(find(".guide-task")).to_contain_text("定位")
    with page.expect_popup() as popup:
        find("#task-guide a").click()
    expect(popup.value.locator("#guide-reading")).to_be_visible()
    popup.value.close()
    screenshot("qiyan-context-guide.jpg")
    page.keyboard.press("Escape")
    expect(find("#guide-toggle")).to_be_focused()
    expect(find("#reading-unresolved")).to_have_value("为什么改变训练集大小会影响比较？")
    expect(find("#reading-answer")).to_have_value("我想先在同一数据划分下比较两种方法。")
    assert find("#paper-body").inner_text() == text
    expect(find("#guide-hint")).to_be_hidden()
    print("PASS reading section, unsent draft, full tutorial, Escape and focus return")

    open_page("explore")
    expect(find("#results-region")).to_contain_text("还没有方向")
    expect(find(".paper-card")).to_have_count(0)
    find("#browse-mode").press("Enter")
    value("interest").fill("图神经网络")
    expect(find("#interest-field")).to_have_value("graph")
    value("interest").press("Enter")
    expect(flow.locator("h2")).to_be_focused()
    expect(flow.locator("h2")).to_contain_text("2 / 3")
    flow.locator("[data-step-next]").click()
    expect(find("#direction-choice-error")).to_contain_text("请先勾选")
    flow.locator('[data-choice="depth"]').check()
    flow.locator("[data-step-next]").click()
    expect(flow.locator("h2")).to_contain_text("3 / 3")
    expect(value("query")).to_have_value(re.compile("message passing"))
    control("back").click()
    expect(flow.locator('[data-choice="depth"]')).to_be_checked()
    control("back").click()
    expect(value("interest")).to_have_value("图神经网络")
    value("interest").fill("搜索")
    expect(find("#interest-field")).to_have_value("")
    value("interest").press("Enter")
    expect(find("#interest-field")).to_be_focused()
    print("PASS graph interest via Enter, step validation, third step, back, ambiguous match")
    value("interest").fill("为什么总给我推荐相似的视频")
    flow.get_by_role("button",name="进入第 2 步：比较方向").click()
    expect(flow.locator(".flow-confirm")).to_have_count(0)
    previous = page.evaluate("JSON.parse(localStorage.getItem('qiyan-directions-v1')).history")
    assert any(h["draft"]["interest"]=="图神经网络" and h["draft"]["query"] for h in previous)
    expect(flow.locator("h2")).to_contain_text("2 / 3")
    flow.locator('[data-choice="why"]').press("Space")
    flow.locator('[data-choice="neighbor"]').check()
    expect(flow.locator('[data-choice="why"]')).to_be_checked()
    screenshot("qiyan-direction-compare.jpg")
    flow.locator("[data-step-next]").press("Enter")
    expect(flow.locator("h2")).to_contain_text("3 / 3")
    value("object").fill("课程短视频")
    value("comparison").fill("隐藏推荐理由")
    control("ideas").click()
    control("idea").first.click()
    expect(value("question")).to_have_value(re.compile("课程短视频"))
    control("reject").click()
    expect(value("question")).to_be_focused()
    expect(value("question")).to_have_value("")
    question = "展示推荐理由会怎样改变学生对课程视频的理解？"
    value("question").fill(question)
    value("en").fill("explainable recommendation")
    control("compose").filter(has_text="英文").click()
    expect(value("query")).to_have_value("explainable recommendation")
    print("PASS interest, related directions, multiple choices, editable and rejectable questions")

    # One genuine request, using the project's normal endpoint including its normal cache.
    with page.expect_response(lambda r: "/api/search?" in r.url,timeout=80000) as result:
        control("search").click()
    assert result.value.ok, "Live Crossref unavailable: " + str(result.value.status)
    data = result.value.json()
    assert data["mode"] == "live" and data["papers"] and data["provenance"]["fetchedAt"]
    expect(find("#results-region")).to_contain_text(question)
    expect(find(".source-strip")).to_contain_text("实时检索")
    expect(find(".paper-card").first.locator("a").first).to_have_attribute("href",re.compile("^https://"))
    find('.paper-card [data-action="plan"]').first.click()
    find('.paper-card [data-action="open-reading"]').first.click()
    expect(find("#reading-unresolved")).to_have_value(question)
    page.goto(BASE + "/#plan")
    expect(find(".plan-row").first).to_be_visible()
    page.goto(BASE + "/#explore")
    control("experiment").click()
    expect(find('[data-exp-field="question"]')).to_have_value(question)
    expect(find('[data-exp-field="controls"]')).to_have_value("隐藏推荐理由")
    print("PASS genuine Crossref results, source and scope, reading plan, reading question and experiment handoff")

    open_page("explore")
    control("back").click()
    control("back").click()
    flow.locator("#field-examples summary").click()
    control("rotate").click()
    flow.locator('[data-flow="field"][data-id="graph"]').click()
    expect(flow.locator(".flow-confirm")).to_have_count(0)
    expect(flow.locator("h2")).to_contain_text("2 / 3")
    expect(find(".paper-card")).to_have_count(0)
    expect(flow.locator('[data-choice="why"]')).to_have_count(0)
    flow.get_by_text("找回以前的探索",exact=False).click()
    control("restore").filter(has_text=question).first.click()
    control("accept").click()
    expect(value("question")).to_have_value(question)
    print("PASS upstream change, invalidation and recovery from saved history")

    find("#direct-mode").press("Enter")
    expect(find("#query-input")).to_be_focused()
    find("#query-input").fill("graph neural network")
    find("#filter-toggle").click()
    find("#from-year").fill("2020")
    guide()
    page.keyboard.press("Escape")
    expect(find("#query-input")).to_have_value("graph neural network")
    expect(find("#from-year")).to_have_value("2020")
    # Inject transport failures only in this isolated test page.
    page.route("**/api/search?**",lambda route:route.fulfill(status=503,json={"error":"QA 网络暂不可用"}))
    find("#query-input").press("Enter")
    expect(find("#search-error")).to_contain_text("网络暂不可用")
    expect(find("#results-region")).to_contain_text("重试")
    expect(find(".paper-card")).to_have_count(0)
    empty = dict(data, papers=[], stats=dict(data["stats"],recommended=0), route=dict(data["route"],steps=[]))
    page.unroute("**/api/search?**")
    page.route("**/api/search?**",lambda route:route.fulfill(json=dict(empty,query="graph neural network")))
    find('[data-action="retry"]').click()
    expect(find("#results-region")).to_contain_text("清除筛选并重试")
    page.unroute("**/api/search?**")
    find('.search-panel [data-action="example"]').click()
    expect(find(".source-strip")).to_contain_text("示例快照")
    print("PASS direct search, filters, network failure, empty response and explicit snapshot")

    # Deliberately ignore AbortSignal so a late success reaches the identity guard.
    page.evaluate("""() => {
      const original=window.fetch;
      window.fetch=(url,opts) => String(url).includes('q=slow-qa') ?
        new Promise(resolve => {window.releaseLate=() => resolve(new Response(JSON.stringify(window.lateData)))}) :
        original(url,opts);
    }""")
    page.evaluate("(d) => {window.lateData = {...d,query:'slow-qa'}}",data)
    find("#query-input").fill("slow-qa")
    find("#query-input").press("Enter")
    expect(find("#results-region")).to_have_attribute("aria-busy","true")
    find("#browse-mode").click()
    page.evaluate("() => window.releaseLate()")
    expect(find(".paper-card")).to_have_count(0)
    assert page.evaluate("JSON.parse(localStorage.getItem('qiyan-workspace-v1')).lastResult") is None
    print("PASS delayed response cannot replace changed scope or persist stale data")

    open_page("reading")
    find('[data-r-action="sample-reading"]').click()
    page.route("**/api/ai",lambda r:r.fulfill(status=503,json={"error":"QA 模型不可用"}))
    if find("#reading-answer").is_visible():
        find("#reading-answer").fill("核对原文后，我认为需要检查比较条件。")
        find('[data-r-action="submit-answer"]').click()
    else:
        find('[data-r-action="analyze-reading"]').first.click()
    expect(find("#toast")).to_contain_text("API 设置")
    print("PASS model failure shows recovery action")
    assert not errors, errors
    ctx.close()

    mobile = browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    page = mobile.new_page()
    page.goto(BASE + "/#explore")
    find = page.locator
    find("#guide-hint [data-skip]").tap()
    page.reload()
    expect(find("#guide-hint")).to_be_hidden()
    find("#guide-toggle").press("Enter")
    expect(find(".guide-task")).to_contain_text("怎样操作")
    region = find(".guide-shell").bounding_box()
    assert find("#main").bounding_box()["y"] >= region["y"] + region["height"] - 1
    find("#query-input").fill("帮助打开时也可以输入")
    page.keyboard.press("Escape")
    expect(find("#guide-toggle")).to_be_focused()
    expect(find("#query-input")).to_have_value("帮助打开时也可以输入")
    find("#browse-mode").press("Enter")
    find('[data-value="interest"]').fill("如何认识我家附近的潮汐")
    expect(find("#direction-flow")).to_contain_text("演示模式")
    find("#interest-step button[type=submit]").tap()
    expect(find("#direction-flow")).to_contain_text("本地规则生成")
    expect(find("#direction-flow")).to_contain_text("如何认识我家附近的潮汐")
    find('[data-value="custom"]').fill("观察潮位")
    find('[data-value="custom"]').press("Enter")
    find('[data-value="question"]').fill("同一地点的潮位如何随时间变化？")
    find('[data-value="query"]').fill("tidal height")
    page.route("**/api/search?**",lambda r:r.fulfill(json=dict(empty,query="tidal height",englishQuery="tidal height")))
    find('[data-flow="search"]').press("Enter")
    expect(find("#results-region")).to_contain_text("当前条件下没有推荐")
    find('[data-flow="back"]').press("Enter")
    expect(find("#direction-flow h2")).to_contain_text("2 / 3")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    print("PASS narrow viewport, skip/reopen, keyboard, unknown interest, custom direction, search and back")
    mobile.close()

    # Controlled provider errors and late responses, independent of live billing.
    ctx = browser.new_context()
    page = ctx.new_page()
    source = dict(provider="compatible", model="fixture-model", isDemo=False)
    page.route("**/api/ai/session", lambda route:route.fulfill(json=source))
    page.goto(BASE + "/#explore")
    page.locator("#browse-mode").click()
    value = page.locator('[data-value="interest"]')
    value.fill("生物数据")
    expect(page.locator("#interest-suggestion")).to_contain_text("fixture-model")
    page.route("**/api/ai",lambda route:route.fulfill(status=503,json={"error":"模型暂时不可用"}))
    value.press("Enter")
    expect(page.locator(".flow-status")).to_contain_text("模型暂时不可用")
    expect(value).to_have_value("生物数据")
    page.evaluate("""() => {
      const original=window.fetch;
      window.fetch=(url, opts) => url === '/api/ai' ? new Promise(resolve => {
        window.releaseSuggestion = () => resolve(new Response(JSON.stringify({
          provider:'compatible',model:'fixture-model',isDemo:false,result:{field:'旧领域',options:[]}
        })));
      }) : original(url,opts);
    }""")
    value.press("Enter")
    expect(page.locator("#interest-step [type=submit]")).to_be_disabled()
    value.fill("古代建筑")
    page.evaluate("() => window.releaseSuggestion()")
    expect(page.locator("#direction-flow h2")).to_contain_text("1 / 3")
    expect(value).to_have_value("古代建筑")
    assert page.evaluate("JSON.parse(localStorage.getItem('qiyan-directions-v1')).draft.suggestion === undefined")
    print("PASS provider failure is explicit, retry keeps the draft, stale suggestions are discarded")
    ctx.close()

    ctx = browser.new_context()
    page = ctx.new_page()
    page.goto(BASE + "/#explore")
    # Reopen the older step-2 draft shown in the bug report.
    old = dict(step=2, field="suggested", interest="AI4S", chosen=[],
               suggestion=dict(field="人工智能驱动的科学研究", aiSource=source, options=[]))
    page.evaluate("(d)=>localStorage.setItem('qiyan-directions-v1',JSON.stringify({guided:true,draft:d,history:[]}))",old)
    page.reload()
    expect(page.locator("#direction-flow")).to_contain_text("不同学科")
    page.get_by_role("button",name="调整兴趣范围").click()
    expect(page.locator("#science-lens")).to_be_focused()
    page.locator("#science-lens").select_option("weather")
    page.locator("#interest-step button[type=submit]").click()
    expect(page.locator(".flow-check")).to_have_count(2)
    expect(page.locator("#direction-flow")).to_contain_text("次日气温预测")
    expect(page.locator("#direction-flow")).not_to_contain_text("晶体带隙预测")
    page.locator("[data-choice]").first.check()
    page.locator("[data-step-next]").click()
    expect(page.locator("[data-value=query]")).to_have_value(re.compile("air temperature"))
    page.reload()
    expect(page.locator("[data-value=query]")).to_have_value(re.compile("air temperature"))
    print("PASS legacy AI4S draft, visible scope, weather-only choices and matching search terms")
    ctx.close()

    ctx = browser.new_context()
    page = ctx.new_page()
    page.route("**/api/ai/session", lambda route:route.fulfill(json=source))
    def scope_response(route):
        payload = route.request.post_data_json
        assert payload["action"] == "explore.suggest"
        assert "只看天气预报" in payload["data"]["interest"]
        def option(name, en):
            return dict(name=name,problem=name+"有哪些评价方法？",reason="比较公开观测数据上的预测结果。",
                        method="比较预测误差",need="公开数据",baseline="历史平均值",en=en,zh=name,synonym="")
        items = [option("次日气温预测","air temperature prediction"),option("晶体带隙预测","band gap prediction")]
        if scope_response.retry:
            items.append(option("降水概率估计","precipitation probability"))
        scope_response.retry = True
        route.fulfill(json=dict(**source,result=dict(field="AI for Science",options=items)))
    scope_response.retry = False
    page.route("**/api/ai",scope_response)
    page.goto(BASE + "/#explore")
    page.locator("#browse-mode").click()
    page.locator("[data-value=interest]").fill("AI4S")
    expect(page.locator("#interest-suggestion")).to_contain_text("fixture-model")
    page.locator("#science-lens").select_option("weather")
    page.locator("#interest-step button[type=submit]").click()
    expect(page.locator(".flow-status")).to_contain_text("可比较的方向不足两个")
    page.locator("#interest-step button[type=submit]").click()
    expect(page.locator(".flow-check")).to_have_count(2)
    expect(page.locator("#direction-step")).not_to_contain_text("晶体带隙")
    expect(page.locator("#direction-step")).to_contain_text("降水概率")
    print("PASS scoped model payload, off-topic filtering, insufficient results and retry")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.getenv("QIYAN_BROWSER","msedge"),headless=True)
        try:
            run(browser)
        finally:
            browser.close()

