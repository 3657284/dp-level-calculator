(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ReportGenerator = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function escapeHtml(value) {
        return String(value === null || value === undefined ? '' : value).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    function formatDate(d) {
        const date = d instanceof Date ? d : new Date();
        const pad = function (n) { return n < 10 ? '0' + n : String(n); };
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
            + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }

    function formatDateCompact(d) {
        const date = d instanceof Date ? d : new Date();
        const pad = function (n) { return n < 10 ? '0' + n : String(n); };
        return date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate());
    }

    function sanitizeFileName(name) {
        return String(name || 'DP-LEVEL').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'DP-LEVEL';
    }

    function buildDefaultFileName(calculation, ext) {
        const r = calculation && calculation.result ? calculation.result : {};
        const tag = r.tagNo ? sanitizeFileName(r.tagNo) : '差压液位';
        return tag + '_差压液位计算书_' + formatDateCompact(new Date()) + '.' + (ext || 'html');
    }

    function buildPlainTextReport(calculation, meta) {
        const r = calculation.result;
        const warnings = calculation.warnings || [];
        const generatedAt = (meta && meta.generatedAt) ? meta.generatedAt : formatDate(new Date());
        const lines = [];

        lines.push('============================================================');
        lines.push('                差压液位计选型与迁移计算书');
        lines.push('============================================================');
        if (r.tagNo) lines.push('仪表位号 (Tag No.) : ' + r.tagNo);
        if (r.mediumName) lines.push('设备 / 介质名称    : ' + r.mediumName);
        lines.push('安装与计算类型     : ' + r.modeDetailLabel);
        lines.push('计算时间           : ' + generatedAt);
        lines.push('计算基准           : g = 9.80665 m/s²，当地大气压 = 101.325 kPa');
        lines.push('');

        lines.push('【一、核心计算结论】');
        lines.push('  变送器调校范围 : ' + r.rangeText);
        lines.push('  量程下限 (LRV) : ' + r.lrvText + ' kPa');
        lines.push('  量程上限 (URV) : ' + r.urvText + ' kPa');
        lines.push('  有效差压量程   : ' + r.processSpanText + ' kPa');
        lines.push('  零点迁移量     : ' + r.migrationText + ' kPa（' + r.migrationType + '，迁移比 ' + r.migrationRatioText + '）');
        if (r.staticCheck) {
            lines.push('  静压核验结论   : ' + r.staticCheck.status + '（系统静压 '
                + r.staticCheck.minStaticText + ' ～ ' + r.staticCheck.maxStaticText
                + ' kPa(g)，最低绝压 ' + r.staticCheck.minAbsText + ' kPa(a)）');
        }
        lines.push('');

        lines.push('【二、输入参数复核】');
        r.inputs.forEach(function (item) {
            lines.push('  - ' + item.label + '：' + item.value);
        });
        lines.push('');

        lines.push('【三、完整计算过程】');
        r.steps.forEach(function (step) {
            lines.push('  ' + step.title);
            lines.push('    公式：' + step.formula);
            lines.push('    代入：' + step.value);
        });
        lines.push('');

        if (r.staticCheck) {
            lines.push('【四、膜片与变送器本体静压核验（允许范围：' + r.staticCheck.rangeText + '）】');
            r.staticCheck.points.forEach(function (pt) {
                lines.push('  - ' + pt.label + '：' + pt.valueText + ' kPa(g) / '
                    + pt.absText + ' kPa(a) [' + pt.status + ']');
            });
            lines.push('  说明：' + r.staticCheck.note);
            lines.push('');
        }

        if (warnings.length > 0) {
            lines.push('【' + (r.staticCheck ? '五' : '四') + '、工程提示与注意事项】');
            warnings.forEach(function (w, idx) {
                lines.push('  ' + (idx + 1) + '. ' + w);
            });
            lines.push('');
        }

        lines.push('------------------------------------------------------------');
        lines.push('注：本计算书用于仪表工程核算，最终选型请同步复核变送器膜盒');
        lines.push('URL/LRL 迁移极限、量程比、温漂误差及制造商膜片技术规范。');
        return lines.join('\n');
    }

    function buildHtmlReport(calculation, meta) {
        const r = calculation.result;
        const warnings = calculation.warnings || [];
        const generatedAt = (meta && meta.generatedAt) ? meta.generatedAt : formatDate(new Date());
        const docTitle = (r.tagNo ? r.tagNo + ' - ' : '') + '差压液位计选型与迁移计算书';

        const inputRowsHtml = r.inputs.map(function (item, idx) {
            return '<tr>'
                + '<td class="idx">' + (idx + 1) + '</td>'
                + '<td class="param-name">' + escapeHtml(item.label) + '</td>'
                + '<td class="param-val">' + escapeHtml(item.value) + '</td>'
                + '</tr>';
        }).join('');

        const stepsHtml = r.steps.map(function (step) {
            return '<div class="step-card">'
                + '<div class="step-title">' + escapeHtml(step.title) + '</div>'
                + '<div class="step-row"><span class="step-tag">计算公式</span><span class="step-formula">' + escapeHtml(step.formula) + '</span></div>'
                + '<div class="step-row"><span class="step-tag">数值代入</span><span class="step-value">' + escapeHtml(step.value) + '</span></div>'
                + '</div>';
        }).join('');

        let staticHtml = '';
        if (r.staticCheck) {
            const sc = r.staticCheck;
            const rows = sc.points.map(function (pt) {
                return '<tr>'
                    + '<td>' + escapeHtml(pt.label) + '</td>'
                    + '<td class="num">' + escapeHtml(pt.valueText) + '</td>'
                    + '<td class="num">' + escapeHtml(pt.absText) + '</td>'
                    + '<td class="status-cell"><span class="pill ' + (pt.pass ? 'pill-pass' : 'pill-fail') + '">' + escapeHtml(pt.status) + '</span></td>'
                    + '</tr>';
            }).join('');

            staticHtml = '<section class="block">'
                + '<div class="sec-head">'
                + '<h2>四、膜片与变送器本体静压及防汽化核验</h2>'
                + '<span class="pill ' + (sc.pass ? 'pill-pass' : 'pill-fail') + '">' + escapeHtml(sc.status) + '</span>'
                + '</div>'
                + '<div class="meta-strip">'
                + '<span>允许静压范围：<strong>' + escapeHtml(sc.rangeText) + '</strong></span>'
                + '<span>系统静压极值：<strong>' + escapeHtml(sc.minStaticText) + ' ～ ' + escapeHtml(sc.maxStaticText) + ' kPa(g)</strong></span>'
                + '<span>最低绝压：<strong>' + escapeHtml(sc.minAbsText) + ' kPa(a)</strong></span>'
                + '</div>'
                + '<table class="data-table">'
                + '<thead><tr><th>校核测点</th><th class="num">表压 kPa(g)</th><th class="num">绝压 kPa(a)</th><th class="status-cell">核验状态</th></tr></thead>'
                + '<tbody>' + rows + '</tbody>'
                + '</table>'
                + '<p class="table-note">' + escapeHtml(sc.note) + '</p>'
                + '</section>';
        }

        let warningsHtml = '';
        if (warnings.length > 0) {
            const secNo = r.staticCheck ? '五' : '四';
            warningsHtml = '<section class="block">'
                + '<div class="sec-head"><h2>' + secNo + '、工程提示与注意事项</h2></div>'
                + '<div class="warn-box"><ul>'
                + warnings.map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('')
                + '</ul></div>'
                + '</section>';
        }

        return '<!DOCTYPE html>\n'
            + '<html lang="zh-CN">\n<head>\n'
            + '<meta charset="UTF-8" />\n'
            + '<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
            + '<title>' + escapeHtml(docTitle) + '</title>\n'
            + '<style>\n'
            + '  @page { size: A4; margin: 14mm 15mm; }\n'
            + '  * { box-sizing: border-box; }\n'
            + '  body { margin: 0; padding: 24px; background: #eef3f5; color: #1a2f38; font-family: "Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 13px; line-height: 1.6; }\n'
            + '  .sheet { max-width: 820px; margin: 0 auto; background: #fff; border-radius: 10px; box-shadow: 0 10px 30px rgba(16, 45, 61, 0.1); overflow: hidden; }\n'
            + '  .header { padding: 24px 30px 20px; background: linear-gradient(135deg, #0f2c3c 0%, #15536b 100%); color: #fff; }\n'
            + '  .header-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }\n'
            + '  .doc-kicker { font-size: 10px; letter-spacing: 1.6px; color: #9ad9dc; text-transform: uppercase; }\n'
            + '  .header h1 { margin: 6px 0 4px; font-size: 22px; font-weight: 700; letter-spacing: 0.5px; }\n'
            + '  .header-sub { margin: 0; font-size: 12px; color: #cce6ec; }\n'
            + '  .tag-badge { padding: 8px 14px; border: 1px solid rgba(154,217,220,.45); border-radius: 8px; background: rgba(255,255,255,.08); text-align: right; min-width: 150px; }\n'
            + '  .tag-badge .t-lbl { font-size: 10px; color: #9ad9dc; }\n'
            + '  .tag-badge .t-val { font-size: 16px; font-weight: 700; color: #fff; margin-top: 2px; }\n'
            + '  .header-meta { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.16); font-size: 12px; color: #d6eef2; }\n'
            + '  .content { padding: 22px 30px 26px; }\n'
            + '  .block { margin-bottom: 20px; page-break-inside: avoid; }\n'
            + '  .sec-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 2px solid #15536b; }\n'
            + '  .sec-head h2 { margin: 0; font-size: 15px; color: #123c4e; font-weight: 700; }\n'
            + '  .kpi-grid { display: grid; grid-template-columns: 1.5fr 1fr 1fr; gap: 10px; }\n'
            + '  .kpi { padding: 14px 16px; border: 1px solid #d9e5e9; border-radius: 8px; background: #f8fbfc; }\n'
            + '  .kpi.primary { background: #123f52; border-color: #123f52; color: #fff; }\n'
            + '  .kpi .k-lbl { font-size: 11px; color: #677f88; }\n'
            + '  .kpi.primary .k-lbl { color: #a7cbd4; }\n'
            + '  .kpi .k-val { margin-top: 4px; font-size: 19px; font-weight: 700; color: #143b4a; }\n'
            + '  .kpi.primary .k-val { color: #fff; }\n'
            + '  .kpi .k-sub { margin-top: 4px; font-size: 11px; color: #677f88; }\n'
            + '  .kpi.primary .k-sub { color: #b9d7de; }\n'
            + '  .data-table { width: 100%; border-collapse: collapse; font-size: 12px; }\n'
            + '  .data-table th, .data-table td { padding: 8px 10px; border: 1px solid #dce6ea; text-align: left; }\n'
            + '  .data-table th { background: #edf4f6; color: #20414d; font-weight: 600; }\n'
            + '  .data-table tr:nth-child(even) td { background: #fafcfd; }\n'
            + '  .data-table td.idx { width: 38px; text-align: center; color: #7b9098; }\n'
            + '  .data-table td.param-name { width: 38%; color: #314b56; font-weight: 500; }\n'
            + '  .data-table .num { text-align: right; font-variant-numeric: tabular-nums; }\n'
            + '  .data-table .status-cell { text-align: center; width: 145px; }\n'
            + '  .step-card { margin-bottom: 10px; padding: 11px 14px; border: 1px solid #dce6ea; border-left: 4px solid #176f89; border-radius: 6px; background: #fbfdfe; page-break-inside: avoid; }\n'
            + '  .step-title { font-weight: 700; color: #173a48; font-size: 13px; margin-bottom: 6px; }\n'
            + '  .step-row { display: flex; gap: 10px; margin-top: 4px; font-size: 12px; }\n'
            + '  .step-tag { flex: 0 0 60px; color: #718790; font-weight: 600; }\n'
            + '  .step-formula { color: #16657d; font-family: "Consolas", "Cascadia Mono", "Microsoft YaHei", monospace; }\n'
            + '  .step-value { color: #2d444e; }\n'
            + '  .meta-strip { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-bottom: 10px; padding: 8px 12px; border-radius: 6px; background: #f2f7f9; font-size: 12px; color: #3f5a65; }\n'
            + '  .pill { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }\n'
            + '  .pill-pass { background: #e3f4ec; color: #1f6f54; }\n'
            + '  .pill-fail { background: #fdecea; color: #b2372e; }\n'
            + '  .table-note { margin: 8px 0 0; font-size: 11px; color: #718790; }\n'
            + '  .warn-box { padding: 12px 16px; border: 1px solid #ebd7a7; border-left: 4px solid #c99227; border-radius: 6px; background: #fffaf0; color: #7d5b19; font-size: 12px; }\n'
            + '  .warn-box ul { margin: 0; padding-left: 18px; }\n'
            + '  .warn-box li { margin: 4px 0; }\n'
            + '  .signoff { margin-top: 22px; padding-top: 14px; border-top: 1px solid #d7e2e6; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; font-size: 12px; color: #47616c; }\n'
            + '  .signoff .s-box { padding-bottom: 6px; border-bottom: 1px dashed #b9cad1; }\n'
            + '  .footer { margin-top: 14px; font-size: 11px; color: #83969e; text-align: center; }\n'
            + '  @media print { body { padding: 0; background: #fff; } .sheet { box-shadow: none; border-radius: 0; max-width: none; } }\n'
            + '</style>\n</head>\n<body>\n'
            + '<div class="sheet">\n'
            + '  <header class="header">\n'
            + '    <div class="header-top">\n'
            + '      <div>\n'
            + '        <div class="doc-kicker">INSTRUMENTATION ENGINEERING CALCULATION SHEET</div>\n'
            + '        <h1>差压液位计选型与迁移计算书</h1>\n'
            + '        <p class="header-sub">' + escapeHtml(r.modeDetailLabel) + '</p>\n'
            + '      </div>\n'
            + '      <div class="tag-badge">\n'
            + '        <div class="t-lbl">仪表位号 TAG NO.</div>\n'
            + '        <div class="t-val">' + escapeHtml(r.tagNo || '未填写') + '</div>\n'
            + '      </div>\n'
            + '    </div>\n'
            + '    <div class="header-meta">\n'
            + '      <span>设备 / 介质：<strong>' + escapeHtml(r.mediumName || '未填写') + '</strong></span>\n'
            + '      <span>计算时间：<strong>' + escapeHtml(generatedAt) + '</strong></span>\n'
            + '      <span>计算基准：<strong>g = 9.80665 m/s²，P_atm = 101.325 kPa</strong></span>\n'
            + '    </div>\n'
            + '  </header>\n'
            + '  <div class="content">\n'
            + '    <section class="block">\n'
            + '      <div class="sec-head"><h2>一、核心计算结论</h2></div>\n'
            + '      <div class="kpi-grid">\n'
            + '        <div class="kpi primary">\n'
            + '          <div class="k-lbl">变送器调校范围 (4 ～ 20 mA)</div>\n'
            + '          <div class="k-val">' + escapeHtml(r.rangeText) + '</div>\n'
            + '          <div class="k-sub">LRV ' + escapeHtml(r.lrvText) + ' kPa &nbsp;|&nbsp; URV ' + escapeHtml(r.urvText) + ' kPa</div>\n'
            + '        </div>\n'
            + '        <div class="kpi">\n'
            + '          <div class="k-lbl">有效差压量程 ΔPspan</div>\n'
            + '          <div class="k-val">' + escapeHtml(r.processSpanText) + ' kPa</div>\n'
            + '          <div class="k-sub">有效跨度 ' + escapeHtml(r.effectiveLevelSpan.toFixed(3)) + ' m</div>\n'
            + '        </div>\n'
            + '        <div class="kpi">\n'
            + '          <div class="k-lbl">零点迁移量 ΔP₀（' + escapeHtml(r.migrationType) + '）</div>\n'
            + '          <div class="k-val">' + escapeHtml(r.migrationText) + ' kPa</div>\n'
            + '          <div class="k-sub">迁移比 |ΔP₀|/ΔPspan = ' + escapeHtml(r.migrationRatioText) + '</div>\n'
            + '        </div>\n'
            + '      </div>\n'
            + '    </section>\n'
            + '    <section class="block">\n'
            + '      <div class="sec-head"><h2>二、设计输入参数复核</h2></div>\n'
            + '      <table class="data-table">\n'
            + '        <thead><tr><th class="idx">#</th><th>参数名称</th><th>设计值与说明</th></tr></thead>\n'
            + '        <tbody>' + inputRowsHtml + '</tbody>\n'
            + '      </table>\n'
            + '    </section>\n'
            + '    <section class="block">\n'
            + '      <div class="sec-head"><h2>三、完整计算过程</h2></div>\n'
            + '      ' + stepsHtml + '\n'
            + '    </section>\n'
            + '    ' + staticHtml + '\n'
            + '    ' + warningsHtml + '\n'
            + '    <div class="signoff">\n'
            + '      <div class="s-box">编制：</div>\n'
            + '      <div class="s-box">校核：</div>\n'
            + '      <div class="s-box">审核：</div>\n'
            + '      <div class="s-box">日期：' + escapeHtml(generatedAt.slice(0, 10)) + '</div>\n'
            + '    </div>\n'
            + '    <div class="footer">本计算书由差压液位计算软件 v1.1.0 生成，用于工程核算；最终选型请同步复核变送器膜盒 URL/LRL 迁移极限、量程比、温度影响及制造商膜片规范。</div>\n'
            + '  </div>\n'
            + '</div>\n'
            + '</body>\n</html>\n';
    }

    return {
        buildDefaultFileName: buildDefaultFileName,
        buildPlainTextReport: buildPlainTextReport,
        buildHtmlReport: buildHtmlReport,
    };
});
