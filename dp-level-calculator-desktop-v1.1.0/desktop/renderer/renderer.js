(function () {
    const calc = window.LevelCalculator;
    const reportGen = window.ReportGenerator;
    const STORAGE_KEY = 'dp-level-calc-history';
    const MAX_HISTORY = 20;

    const $ = (id) => document.getElementById(id);

    const FIELDS = [
        'tagNo', 'mediumName',
        'processDensity', 'gasDensity', 'minLevel', 'levelSpan', 'tapGap', 'hpColumn',
        'fillDensity', 'isolDensity', 'condensateDensity',
        'operatingPressure', 'staticMin', 'staticMax',
    ];

    const DEFAULT_FORMS = {
        flange: {
            tagNo: 'LT-1001', mediumName: '脱硫塔 / 循环水',
            processDensity: '1000', gasDensity: '0', minLevel: '0.00', levelSpan: '2.00',
            tapGap: '2.50', hpColumn: '1.00', fillDensity: '950',
            isolDensity: '1000', condensateDensity: '998',
            operatingPressure: '200', staticMin: '-100', staticMax: '1000',
        },
        'single-flange': {
            tagNo: 'LT-2001', mediumName: '常压储槽 / 工艺水',
            processDensity: '1000', gasDensity: '0', minLevel: '0.00', levelSpan: '2.00',
            tapGap: '2.50', hpColumn: '0.00', fillDensity: '950',
            isolDensity: '1000', condensateDensity: '998',
            operatingPressure: '0', staticMin: '-100', staticMax: '1000',
        },
        impulse: {
            tagNo: 'LT-3001', mediumName: '冷凝液罐 / 轻质油',
            processDensity: '800', gasDensity: '0', minLevel: '0.20', levelSpan: '1.80',
            tapGap: '2.00', hpColumn: '0.80', fillDensity: '950',
            isolDensity: '1000', condensateDensity: '998',
            operatingPressure: '200', staticMin: '-100', staticMax: '1000',
        },
    };

    let mode = 'flange';
    let condensateEnabled = true;
    let singleFlangeType = 'open-vented';
    let singleFlangeDirectMount = true;
    let lastCalculation = null;
    let toastTimer = null;
    let history = loadHistory();

    function loadHistory() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch (e) {
            return [];
        }
    }

    function saveHistory() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
        } catch (e) {
            /* ignore */
        }
        updateHistoryBadge();
    }

    function updateHistoryBadge() {
        const el = $('historyCount');
        if (el) el.textContent = String(history.length);
    }

    function showToast(message) {
        const el = $('toast');
        el.textContent = message;
        el.classList.remove('hidden');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.classList.add('hidden');
        }, 2600);
    }

    function fillForm(form) {
        FIELDS.forEach((f) => {
            const el = $(f);
            if (el) el.value = form[f] !== undefined ? form[f] : '';
        });
    }

    function getForm() {
        const form = {};
        FIELDS.forEach((f) => {
            const el = $(f);
            form[f] = el ? el.value : '';
        });
        return form;
    }

    function getCurrentOptions() {
        return {
            condensateEnabled: condensateEnabled,
            singleFlangeType: singleFlangeType,
            singleFlangeDirectMount: singleFlangeDirectMount,
        };
    }

    function dateText(d) {
        const p = (v) => (v < 10 ? '0' + v : String(v));
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
            + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }

    function escapeHtml(s) {
        return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
        }[c]));
    }

    /* 动态工程安装示意图（随模式与 hH 正负实时更新） */
    function renderSchematic() {
        const isFlange = mode === 'flange';
        const isSingle = mode === 'single-flange';
        const isImpulse = mode === 'impulse';
        const isOpenSingle = isSingle && singleFlangeType === 'open-vented';
        const isClosedSingle = isSingle && singleFlangeType === 'closed-gas-leg';
        const isDirectMount = isSingle && singleFlangeDirectMount;
        const hasUpperTap = isFlange || isImpulse || isClosedSingle;
        const hasWetLp = isFlange || ((isImpulse || isClosedSingle) && condensateEnabled);

        const hpVal = Number($('hpColumn') ? $('hpColumn').value : 0);
        const txAboveHp = !isDirectMount && Number.isFinite(hpVal) && hpVal < 0;

        // 变送器坐标
        const txX = isDirectMount ? 245 : 355;
        const txY = isDirectMount ? 150 : (txAboveHp ? 92 : 184);

        const modeTag = isFlange
            ? '隔膜双法兰（毛细管）'
            : isImpulse
                ? (condensateEnabled ? '引压管 · 湿式负压侧' : '引压管 · 干式负压侧')
                : (isOpenSingle ? '单法兰 · 敞口常压' : '单法兰 · 密闭气相引压') + (isDirectMount ? '（直装）' : '（远传）');
        $('schematicModeTag').textContent = modeTag;

        const lpStroke = isFlange ? '#0284c7' : (hasWetLp ? '#0d9488' : '#94a3b8');
        const lpDash = (!isFlange && !hasWetLp) ? 'stroke-dasharray="5 3"' : '';
        const hpStroke = isFlange || (isSingle && !isDirectMount) ? '#0284c7' : '#0f4c64';

        // 敞口罐顶部开口，密闭罐顶部封头
        const tankTop = isOpenSingle
            ? '<path d="M 90 36 L 90 170 Q 90 182 105 182 L 195 182 Q 210 182 210 170 L 210 36" fill="#ffffff" stroke="#334155" stroke-width="2.2"/>'
            + '<text x="150" y="28" text-anchor="middle" font-size="11" fill="#64748b">敞口通大气 (P = 0)</text>'
            : '<rect x="90" y="34" width="120" height="148" rx="18" fill="#ffffff" stroke="#334155" stroke-width="2.2"/>'
            + '<text x="150" y="53" text-anchor="middle" font-size="11" fill="#475569" font-weight="600">气相 P操作</text>';

        // 液位填充区域
        const liquidSvg = '<path d="M 91.5 102 L 208.5 102 L 208.5 168 Q 208.5 180.5 195 180.5 L 105 180.5 Q 91.5 180.5 91.5 168 Z" fill="#e0f2fe"/>'
            + '<line x1="91.5" y1="102" x2="208.5" y2="102" stroke="#0284c7" stroke-width="1.8"/>'
            + '<line x1="91.5" y1="138" x2="208.5" y2="138" stroke="#0284c7" stroke-width="1.2" stroke-dasharray="4 3"/>'
            + '<text x="150" y="96" text-anchor="middle" font-size="10.5" fill="#0369a1" font-weight="600">最大液位 (h₀ + H)</text>'
            + '<text x="150" y="133" text-anchor="middle" font-size="10.5" fill="#0369a1">最小液位 (h₀)</text>';

        // 左侧液位标尺（H 与 h0）
        const leftDim = '<line x1="72" y1="102" x2="72" y2="138" stroke="#0284c7" stroke-width="1.4"/>'
            + '<line x1="67" y1="102" x2="77" y2="102" stroke="#0284c7" stroke-width="1.4"/>'
            + '<line x1="67" y1="138" x2="77" y2="138" stroke="#0284c7" stroke-width="1.4"/>'
            + '<text x="64" y="124" text-anchor="end" font-size="11.5" fill="#0369a1" font-weight="700">H</text>'
            + '<line x1="72" y1="138" x2="72" y2="156" stroke="#64748b" stroke-width="1.2"/>'
            + '<line x1="67" y1="156" x2="88" y2="156" stroke="#64748b" stroke-width="1.1" stroke-dasharray="2 2"/>'
            + '<text x="64" y="151" text-anchor="end" font-size="11" fill="#475569" font-weight="600">h₀</text>';

        // 高压取压口 (210, 156)
        const hpTap = '<line x1="210" y1="156" x2="226" y2="156" stroke="#334155" stroke-width="3"/>'
            + '<line x1="226" y1="149" x2="226" y2="163" stroke="#0f4c64" stroke-width="3"/>'
            + '<text x="220" y="175" font-size="10" fill="#0f4c64" font-weight="700">HP</text>';

        // 低压取压口 (210, 68)
        let lpTapAndLine = '';
        let tapGapDim = '';
        if (hasUpperTap) {
            lpTapAndLine += '<line x1="210" y1="68" x2="226" y2="68" stroke="#334155" stroke-width="3"/>'
                + '<line x1="226" y1="61" x2="226" y2="75" stroke="' + lpStroke + '" stroke-width="3"/>'
                + '<text x="220" y="57" font-size="10" fill="' + lpStroke + '" font-weight="700">LP</text>'
                + '<path d="M 226 68 L ' + (txX + 16) + ' 68 L ' + (txX + 16) + ' ' + (txY - 14) + '" fill="none" stroke="' + lpStroke + '" stroke-width="2.2" ' + lpDash + '/>';

            // Δh 标注
            tapGapDim = '<line x1="258" y1="68" x2="258" y2="156" stroke="#334155" stroke-width="1.3"/>'
                + '<line x1="253" y1="68" x2="263" y2="68" stroke="#334155" stroke-width="1.3"/>'
                + '<line x1="253" y1="156" x2="263" y2="156" stroke="#334155" stroke-width="1.3"/>'
                + '<text x="266" y="116" font-size="11.5" fill="#1e293b" font-weight="700">Δh</text>';
        }

        // 高压管线/毛细管
        let hpLine = '';
        let hhDim = '';
        if (isDirectMount) {
            hpLine = '<line x1="226" y1="156" x2="' + (txX - 20) + '" y2="' + txY + '" stroke="#0f4c64" stroke-width="2.4"/>';
        } else {
            hpLine = '<path d="M 226 156 L ' + (txX - 16) + ' 156 L ' + (txX - 16) + ' ' + (txY - (txAboveHp ? -14 : 14)) + '" fill="none" stroke="' + hpStroke + '" stroke-width="2.2"/>';
            // hH 标注
            const y1 = Math.min(156, txY);
            const y2 = Math.max(156, txY);
            const dimX = 432;
            hhDim = '<line x1="' + (txX + 24) + '" y1="' + txY + '" x2="' + (dimX + 4) + '" y2="' + txY + '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 2"/>'
                + '<line x1="263" y1="156" x2="' + (dimX + 4) + '" y2="156" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 2"/>'
                + '<line x1="' + dimX + '" y1="' + y1 + '" x2="' + dimX + '" y2="' + y2 + '" stroke="#0f4c64" stroke-width="1.5"/>'
                + '<text x="' + (dimX + 8) + '" y="' + ((y1 + y2) / 2 + 4) + '" font-size="11.5" fill="' + (txAboveHp ? '#b45309' : '#0f4c64') + '" font-weight="700">hH ' + (txAboveHp ? '(< 0)' : '(≥ 0)') + '</text>';
        }

        // 变送器本体
        const txSvg = '<g transform="translate(' + txX + ',' + txY + ')">'
            + '<circle cx="0" cy="0" r="20" fill="#0f2937" stroke="#0284c7" stroke-width="2.2"/>'
            + '<text x="0" y="4" text-anchor="middle" font-size="11" fill="#ffffff" font-weight="700">LT</text>'
            + '<text x="-12" y="-24" text-anchor="middle" font-size="9.5" fill="#0f4c64" font-weight="700">H</text>'
            + (hasUpperTap
                ? '<text x="14" y="-24" text-anchor="middle" font-size="9.5" fill="' + lpStroke + '" font-weight="700">L</text>'
                : '<text x="0" y="33" text-anchor="middle" font-size="9.5" fill="#64748b">L 通大气</text>')
            + '</g>';

        // 图例
        const legend = '<text x="20" y="210" font-size="10.5" fill="#64748b">'
            + (isFlange ? '● 蓝色实线：毛细管填充液（hL = hH + Δh）'
                : isImpulse ? (hasWetLp ? '● 实线：高压引压液 / 负压冷凝液（hL = hH + Δh）' : '● 虚线：干式负压侧（hL = 0）')
                    : (isOpenSingle ? '● 敞口常压容器：低压侧直通大气（hL = 0）' : (hasWetLp ? '● 密闭单法兰：负压侧湿式冷凝液（hL = hH + Δh）' : '● 密闭单法兰：负压侧干式气相（hL = 0）')))
            + '</text>';

        $('schematic-container').innerHTML =
            '<svg viewBox="0 0 510 220" xmlns="http://www.w3.org/2000/svg">'
            + liquidSvg + tankTop + leftDim + hpTap + lpTapAndLine + tapGapDim + hpLine + hhDim + txSvg + legend
            + '</svg>';
    }

    function applyModeUI() {
        const isFlange = mode === 'flange';
        const isSingle = mode === 'single-flange';
        const isImpulse = mode === 'impulse';
        const isOpenSingle = isSingle && singleFlangeType === 'open-vented';
        const isClosedSingle = isSingle && singleFlangeType === 'closed-gas-leg';
        const isDirectMount = isSingle && singleFlangeDirectMount;

        const hasTapGap = isFlange || isImpulse || isClosedSingle;
        const hasHpColumn = isFlange || isImpulse || !isDirectMount;
        const showFillDensity = isFlange || (isSingle && !isDirectMount);
        const showCondensateSwitch = isImpulse || isClosedSingle;

        $('singleFlangeOptions').classList.toggle('hidden', !isSingle);
        document.querySelectorAll('.submode').forEach((el) => {
            el.classList.toggle('active', el.dataset.sftype === singleFlangeType);
        });
        $('singleFlangeRemote').checked = !singleFlangeDirectMount;
        $('condensateEnabled').checked = condensateEnabled;

        $('gasDensityField').style.display = hasTapGap ? '' : 'none';
        $('tapGapField').style.display = hasTapGap ? '' : 'none';
        $('hpColumnField').style.display = hasHpColumn ? '' : 'none';
        $('hpColumnStatic').style.display = isDirectMount ? '' : 'none';
        $('fillDensityField').style.display = showFillDensity ? '' : 'none';
        $('isolDensityField').style.display = isImpulse ? '' : 'none';
        $('condensateSwitchRow').style.display = showCondensateSwitch ? '' : 'none';
        $('condensateDensityField').style.display = (showCondensateSwitch && condensateEnabled) ? '' : 'none';

        $('staticSection').style.display = (isFlange || isSingle) ? '' : 'none';
        $('operatingPressureField').style.display = isOpenSingle ? 'none' : '';
        $('operatingPressureStatic').style.display = isOpenSingle ? '' : 'none';

        $('minLevelHelp').textContent = isSingle ? '相对膜片中心安装高度' : '相对高压取压口';
        $('levelSpanHelp').textContent = hasTapGap
            ? '最大液位 − 最小液位（h₀ + H 超 Δh 将截断预警）'
            : '最大液位 − 最小液位';
        $('hpColumnHelp').textContent = isFlange
            ? '不影响双法兰迁移，仅影响毛细管静压'
            : '变送器高于高压口时填负数';
        $('fillDensityHelp').textContent = isFlange
            ? '高、低压侧采用相同填充液（用于迁移与静压校核）'
            : '高压侧毛细管填充液密度（用于迁移与静压校核）';

        renderSchematic();
    }

    function switchMode(next) {
        mode = next;
        if (next === 'single-flange') {
            singleFlangeType = 'open-vented';
            singleFlangeDirectMount = true;
            condensateEnabled = false;
        } else if (next === 'impulse') {
            condensateEnabled = true;
        }
        document.querySelectorAll('.mode').forEach((el) => {
            el.classList.toggle('active', el.dataset.mode === next);
        });
        fillForm(DEFAULT_FORMS[next]);
        applyModeUI();
        clearResult();
    }

    function clearResult() {
        lastCalculation = null;
        $('result-section').innerHTML = '';
        $('result-section').classList.add('hidden');
        $('result-placeholder').classList.remove('hidden');
        $('error-banner').classList.add('hidden');
    }

    function showErrors(errorList) {
        const banner = $('error-banner');
        if (!errorList || errorList.length === 0) {
            banner.classList.add('hidden');
            return;
        }
        banner.innerHTML = '<strong>请先修正 ' + errorList.length + ' 项输入问题</strong>'
            + errorList.map((e) => '<span>• ' + escapeHtml(e) + '</span>').join('');
        banner.classList.remove('hidden');
        banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    async function copyPlainTextReport() {
        if (!lastCalculation || !lastCalculation.result) return;
        const text = reportGen.buildPlainTextReport(lastCalculation, { generatedAt: dateText(new Date()) });
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            showToast('计算书（纯文本）已复制到剪贴板');
        } catch (err) {
            showToast('复制失败，请检查剪贴板权限');
        }
    }

    async function exportHtmlReport() {
        if (!lastCalculation || !lastCalculation.result) return;
        const html = reportGen.buildHtmlReport(lastCalculation, { generatedAt: dateText(new Date()) });
        const fileName = reportGen.buildDefaultFileName(lastCalculation, 'html');
        try {
            if (window.desktop && window.desktop.exportHtmlReport) {
                const res = await window.desktop.exportHtmlReport(html, fileName);
                if (res && !res.canceled) {
                    showToast('已导出 HTML 计算书：' + res.filePath);
                }
            } else {
                const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.click();
                URL.revokeObjectURL(url);
                showToast('已导出 HTML 计算书');
            }
        } catch (err) {
            showToast('导出 HTML 失败：' + (err && err.message ? err.message : '未知错误'));
        }
    }

    async function exportPdfReport() {
        if (!lastCalculation || !lastCalculation.result) return;
        const html = reportGen.buildHtmlReport(lastCalculation, { generatedAt: dateText(new Date()) });
        const fileName = reportGen.buildDefaultFileName(lastCalculation, 'pdf');
        try {
            if (window.desktop && window.desktop.exportPdfReport) {
                showToast('正在生成 A4 PDF 计算书...');
                const res = await window.desktop.exportPdfReport(html, fileName);
                if (res && !res.canceled) {
                    showToast('已导出 PDF 计算书：' + res.filePath);
                }
            } else {
                const win = window.open('', '_blank');
                if (win) {
                    win.document.write(html);
                    win.document.close();
                    win.focus();
                    win.print();
                } else {
                    showToast('请允许弹窗以打印 PDF 计算书');
                }
            }
        } catch (err) {
            showToast('导出 PDF 失败：' + (err && err.message ? err.message : '未知错误'));
        }
    }

    function renderResult(calculation) {
        lastCalculation = calculation;
        const r = calculation.result;
        const warnings = calculation.warnings || [];
        const sec = $('result-section');
        $('result-placeholder').classList.add('hidden');
        sec.classList.remove('hidden');

        const tagText = [r.tagNo ? '<strong>' + escapeHtml(r.tagNo) + '</strong>' : '', r.mediumName ? escapeHtml(r.mediumName) : '']
            .filter(Boolean).join(' · ');

        let html = '';

        // 1. 主调校范围大卡
        html += '<div class="hero-result">'
            + '<div class="hr-top">'
            + '<div class="hr-meta">' + (tagText ? tagText + ' &nbsp;|&nbsp; ' : '') + escapeHtml(r.modeDetailLabel) + '</div>'
            + '<span class="hr-badge ' + (r.migrationType === '负迁移' ? 'negative' : '') + '">' + escapeHtml(r.migrationType) + '</span>'
            + '</div>'
            + '<div class="hr-label">变送器调校范围 (4 ～ 20 mA)</div>'
            + '<div class="hr-range">' + escapeHtml(r.rangeText) + '</div>'
            + '<div class="hr-scale">'
            + '<span>4 mA · LRV ' + escapeHtml(r.lrvText) + ' kPa</span>'
            + '<div class="hr-bar"></div>'
            + '<span>20 mA · URV ' + escapeHtml(r.urvText) + ' kPa</span>'
            + '</div>'
            + '</div>';

        // 2. 三个 KPI 指标卡
        html += '<div class="kpi-row">'
            + '<div class="kpi-card"><div class="kpi-lbl">有效差压量程 ΔP<sub>span</sub></div><div class="kpi-val">' + escapeHtml(r.processSpanText) + '<span>kPa</span></div></div>'
            + '<div class="kpi-card"><div class="kpi-lbl">零点迁移量 ΔP<sub>0</sub></div><div class="kpi-val">' + escapeHtml(r.migrationText) + '<span>kPa</span></div></div>'
            + '<div class="kpi-card"><div class="kpi-lbl">迁移比 |ΔP<sub>0</sub>| / ΔP<sub>span</sub></div><div class="kpi-val">' + escapeHtml(r.migrationRatioText) + '<span>倍</span></div></div>'
            + '</div>';

        // 3. 工程计算书一键复制/导出工具栏
        html += '<div class="report-bar">'
            + '<div class="report-bar-info">'
            + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>'
            + '<span>工程计算书</span>'
            + '</div>'
            + '<div class="report-bar-btns">'
            + '<button type="button" class="btn-report" id="btnCopyReport">一键复制文本</button>'
            + '<button type="button" class="btn-report" id="btnExportHtml">导出 HTML</button>'
            + '<button type="button" class="btn-report solid" id="btnExportPdf">导出 A4 PDF</button>'
            + '</div>'
            + '</div>';

        // 4. 工程预警
        if (warnings.length > 0) {
            html += '<div class="warnings"><div class="w-title">工程提示与预警</div>'
                + warnings.map((w) => '<span>• ' + escapeHtml(w) + '</span>').join('')
                + '</div>';
        }

        // 5. 静压与防汽化核验
        if (r.staticCheck) {
            const sc = r.staticCheck;
            const pointRows = sc.points.map((pt) => '<tr>'
                + '<td>' + escapeHtml(pt.label) + '</td>'
                + '<td class="num">' + escapeHtml(pt.valueText) + '</td>'
                + '<td class="num">' + escapeHtml(pt.absText) + '</td>'
                + '<td><span class="sc-pill ' + (pt.pass ? 'ok' : 'err') + '">' + escapeHtml(pt.status) + '</span></td>'
                + '</tr>').join('');

            html += '<div class="static-card ' + (sc.pass ? 'pass' : 'fail') + '">'
                + '<div class="sc-head"><span>膜片与本体静压及防汽化核验</span><span class="sc-badge">' + escapeHtml(sc.status) + '</span></div>'
                + '<div class="sc-meta">'
                + '<span>允许范围：<strong>' + escapeHtml(sc.rangeText) + '</strong></span>'
                + '<span>系统极值：<strong>' + escapeHtml(sc.minStaticText) + ' ～ ' + escapeHtml(sc.maxStaticText) + ' kPa(g)</strong></span>'
                + '<span>最低绝压：<strong>' + escapeHtml(sc.minAbsText) + ' kPa(a)</strong></span>'
                + '</div>'
                + '<table class="sc-table">'
                + '<thead><tr><th>校核测点</th><th class="num">表压 kPa(g)</th><th class="num">绝压 kPa(a)</th><th>状态</th></tr></thead>'
                + '<tbody>' + pointRows + '</tbody>'
                + '</table>'
                + '<div class="sc-note">' + escapeHtml(sc.note) + '</div>'
                + '</div>';
        }

        // 6. 完整分步计算
        html += '<div class="card">'
            + '<div class="card-header"><span class="card-title">完整计算步骤</span><span class="card-tag">公式与数值代入</span></div>'
            + '<div class="steps-list">'
            + r.steps.map((s) => '<div class="step-item">'
                + '<div class="s-title">' + escapeHtml(s.title) + '</div>'
                + '<div class="s-formula">' + escapeHtml(s.formula) + '</div>'
                + '<div class="s-value">' + escapeHtml(s.value) + '</div>'
                + '</div>').join('')
            + '</div>'
            + '</div>';

        // 7. 输入参数复核
        html += '<div class="card">'
            + '<div class="card-header"><span class="card-title">输入参数复核</span></div>'
            + '<div class="param-grid">'
            + r.inputs.map((i) => '<div class="param-row"><span>' + escapeHtml(i.label) + '</span><span>' + escapeHtml(i.value) + '</span></div>').join('')
            + '</div>'
            + '</div>';

        sec.innerHTML = html;

        $('btnCopyReport').addEventListener('click', copyPlainTextReport);
        $('btnExportHtml').addEventListener('click', exportHtmlReport);
        $('btnExportPdf').addEventListener('click', exportPdfReport);
    }

    function calculate(save) {
        const form = getForm();
        const opts = getCurrentOptions();
        const calculation = calc.calculateLevel(form, mode, opts);
        showErrors(calculation.errorList);
        if (calculation.result) {
            renderResult(calculation);
            if (save) {
                const now = new Date();
                const record = {
                    id: String(now.getTime()) + String(Math.floor(Math.random() * 1000)),
                    createdAt: dateText(now),
                    tagNo: calculation.result.tagNo,
                    mediumName: calculation.result.mediumName,
                    mode: mode,
                    modeText: calculation.result.modeDetailLabel,
                    condensateEnabled: opts.condensateEnabled,
                    singleFlangeType: opts.singleFlangeType,
                    singleFlangeDirectMount: opts.singleFlangeDirectMount,
                    rangeText: calculation.result.rangeText,
                    migrationText: calculation.result.migrationType + ' ' + calculation.result.migrationText + ' kPa',
                    staticText: calculation.result.staticCheck ? calculation.result.staticCheck.status : '无需膜片静压核验',
                    form: form,
                };
                history = [record].concat(history).slice(0, MAX_HISTORY);
                saveHistory();
                renderHistory();
            }
        } else {
            clearResult();
        }
    }

    function renderHistory() {
        const list = $('history-list');
        const keyword = ($('historySearch') ? $('historySearch').value : '').trim().toLowerCase();
        const filtered = keyword
            ? history.filter((h) => [h.tagNo, h.mediumName, h.modeText, h.rangeText].join(' ').toLowerCase().indexOf(keyword) >= 0)
            : history;

        if (filtered.length === 0) {
            list.innerHTML = '<div class="empty"><div class="empty-sym">∅</div><div>'
                + (history.length === 0 ? '暂无计算历史' : '未找到匹配的计算记录')
                + '</div><div style="font-size:12px;margin-top:4px;">完成一次计算后会自动保存在本机</div></div>';
            return;
        }
        list.innerHTML = filtered.map((h) => '<div class="history-card" data-id="' + escapeHtml(h.id) + '">'
            + '<div class="h-top">'
            + '<div class="h-badges">'
            + (h.tagNo ? '<span class="h-tag">' + escapeHtml(h.tagNo) + '</span>' : '')
            + '<span class="h-mode">' + escapeHtml(h.modeText) + '</span>'
            + '</div>'
            + '<span class="h-time">' + escapeHtml(h.createdAt) + '</span>'
            + '</div>'
            + (h.mediumName ? '<div class="h-medium">' + escapeHtml(h.mediumName) + '</div>' : '')
            + '<div class="h-range">' + escapeHtml(h.rangeText) + '</div>'
            + '<div class="h-migration">' + escapeHtml(h.migrationText) + '</div>'
            + '<div class="h-bottom">'
            + '<span class="h-static">' + escapeHtml(h.staticText) + '</span>'
            + '<button type="button" class="btn-del" data-id="' + escapeHtml(h.id) + '">删除</button>'
            + '</div>'
            + '</div>').join('');
    }

    function applyHistoryRecord(id) {
        const rec = history.find((h) => h.id === id);
        if (!rec) return;
        mode = rec.mode || 'flange';
        condensateEnabled = rec.condensateEnabled !== undefined
            ? Boolean(rec.condensateEnabled)
            : (mode === 'impulse');
        singleFlangeType = rec.singleFlangeType === 'closed-gas-leg' ? 'closed-gas-leg' : 'open-vented';
        singleFlangeDirectMount = rec.singleFlangeDirectMount !== undefined
            ? Boolean(rec.singleFlangeDirectMount)
            : true;

        document.querySelectorAll('.mode').forEach((el) => {
            el.classList.toggle('active', el.dataset.mode === mode);
        });
        fillForm(Object.assign({}, DEFAULT_FORMS[mode], rec.form || {}));
        applyModeUI();
        switchTab('calculator');
        calculate(false);
    }

    function switchTab(tab) {
        document.querySelectorAll('.nav-tab').forEach((el) => {
            el.classList.toggle('active', el.dataset.tab === tab);
        });
        $('calculator-panel').classList.toggle('hidden', tab !== 'calculator');
        $('history-panel').classList.toggle('hidden', tab !== 'history');
        if (tab === 'history') renderHistory();
    }

    function clearAllHistory() {
        if (history.length === 0) return;
        if (confirm('将删除本机保存的全部计算记录，是否继续？')) {
            history = [];
            saveHistory();
            renderHistory();
        }
    }

    // 事件绑定
    document.querySelectorAll('.nav-tab').forEach((el) => {
        el.addEventListener('click', () => switchTab(el.dataset.tab));
    });
    document.querySelectorAll('.mode').forEach((el) => {
        el.addEventListener('click', () => switchMode(el.dataset.mode));
    });
    document.querySelectorAll('.submode').forEach((el) => {
        el.addEventListener('click', () => {
            singleFlangeType = el.dataset.sftype;
            if (singleFlangeType === 'closed-gas-leg' && $('operatingPressure').value === '0') {
                $('operatingPressure').value = '200';
            }
            applyModeUI();
            clearResult();
        });
    });
    $('singleFlangeRemote').addEventListener('change', (e) => {
        singleFlangeDirectMount = !e.target.checked;
        if (!singleFlangeDirectMount && $('hpColumn').value === '0.00') {
            $('hpColumn').value = '0.50';
        }
        applyModeUI();
    });
    $('hpColumn').addEventListener('input', renderSchematic);
    $('loadExample').addEventListener('click', () => {
        if (mode === 'single-flange') {
            singleFlangeType = 'open-vented';
            singleFlangeDirectMount = true;
            condensateEnabled = false;
        } else if (mode === 'impulse') {
            condensateEnabled = true;
        }
        fillForm(DEFAULT_FORMS[mode]);
        applyModeUI();
        clearResult();
        showToast('已载入当前模式示例参数');
    });
    $('calculate').addEventListener('click', () => calculate(true));
    $('condensateEnabled').addEventListener('change', (e) => {
        condensateEnabled = e.target.checked;
        applyModeUI();
    });
    $('clearHistory').addEventListener('click', clearAllHistory);
    $('historySearch').addEventListener('input', renderHistory);

    $('history-list').addEventListener('click', (e) => {
        const card = e.target.closest('.history-card');
        if (!card) return;
        if (e.target.classList.contains('btn-del')) {
            history = history.filter((h) => h.id !== card.dataset.id);
            saveHistory();
            renderHistory();
        } else {
            applyHistoryRecord(card.dataset.id);
        }
    });

    // 初始化
    fillForm(DEFAULT_FORMS.flange);
    applyModeUI();
    updateHistoryBadge();
    renderHistory();
})();
