const assert = require('assert');
const {
    calculateLevel,
    GRAVITY,
    ATM_PRESSURE,
    MIN_GAUGE_PRESSURE,
} = require('../desktop/level-calculator');
const {
    buildDefaultFileName,
    buildPlainTextReport,
    buildHtmlReport,
} = require('../desktop/report-generator');

const flangeForm = {
    tagNo: 'LT-1001',
    mediumName: '脱硫塔 / 循环水',
    processDensity: '1000',
    gasDensity: '0',
    minLevel: '0',
    levelSpan: '2',
    tapGap: '2.5',
    hpColumn: '1',
    fillDensity: '950',
    isolDensity: '1000',
    condensateDensity: '998',
    operatingPressure: '200',
    staticMin: '-100',
    staticMax: '1000',
};

const impulseForm = Object.assign({}, flangeForm, {
    tagNo: 'LT-3001',
    processDensity: '800',
    minLevel: '0.2',
    levelSpan: '1.8',
    tapGap: '2',
    hpColumn: '0.8',
});

function close(actual, expected, message) {
    assert(Math.abs(actual - expected) < 1e-9, (message || '数值不一致') + ': ' + actual + ' != ' + expected);
}

let passed = 0;
function test(name, fn) {
    fn();
    passed += 1;
}

test('1. 隔膜双法兰常规工况与变送器本体静压校核', () => {
    const res = calculateLevel(flangeForm, 'flange');
    assert.strictEqual(res.errorList.length, 0);
    close(res.result.processSpan, 1000 * GRAVITY * 2 / 1000, '双法兰量程');
    close(res.result.migration, -950 * GRAVITY * 2.5 / 1000, '双法兰负迁移');
    close(res.result.lrv, res.result.migration);
    close(res.result.urv, res.result.lrv + res.result.processSpan);
    assert.strictEqual(res.result.migrationType, '负迁移');
    assert.strictEqual(res.result.staticCheck.pass, true);
    // 包含 6 个测点：HP取压口(min/max)、LP取压口、HP本体(min/max)、LP本体
    assert.strictEqual(res.result.staticCheck.points.length, 6);
    close(res.result.staticCheck.hpStatic, 200 + 1000 * GRAVITY * 2 / 1000, '高压取压口最大液位静压');
    close(res.result.staticCheck.hpBodyMax, 200 + 1000 * GRAVITY * 2 / 1000 + 950 * GRAVITY * 1 / 1000, '高压本体最大静压');
    close(res.result.staticCheck.lpBody, 200 + 950 * GRAVITY * 3.5 / 1000, '低压本体静压');
});

test('2. 引压管湿式负压侧计算', () => {
    const res = calculateLevel(impulseForm, 'impulse', { condensateEnabled: true });
    assert.strictEqual(res.errorList.length, 0);
    const expectedZero = 800 * GRAVITY * 0.2 / 1000
        + 1000 * GRAVITY * 0.8 / 1000
        - 998 * GRAVITY * 2.8 / 1000;
    close(res.result.migration, expectedZero);
    assert.strictEqual(res.result.staticCheck, null);
});

test('3. 引压管干式负压侧计算', () => {
    const res = calculateLevel(impulseForm, 'impulse', { condensateEnabled: false });
    assert.strictEqual(res.errorList.length, 0);
    const expectedZero = 800 * GRAVITY * 0.2 / 1000 + 1000 * GRAVITY * 0.8 / 1000;
    close(res.result.migration, expectedZero);
    assert.strictEqual(res.result.migrationType, '正迁移');
});

test('4. [P0] 表压物理下限限制为 -101.325 kPa(g)', () => {
    const failOp = calculateLevel(Object.assign({}, flangeForm, { operatingPressure: '-102' }), 'flange');
    assert(failOp.errors.operatingPressure, '低于 -101.325 的操作压力应报错');
    const failMin = calculateLevel(Object.assign({}, flangeForm, { staticMin: '-150' }), 'flange');
    assert(failMin.errors.staticMin, '低于 -101.325 的允许静压下限应报错');
    const okBoundary = calculateLevel(Object.assign({}, flangeForm, { staticMin: String(MIN_GAUGE_PRESSURE) }), 'flange');
    assert.strictEqual(okBoundary.errorList.length, 0, '-101.325 边界值应允许通过');
});

test('5. [P0] h₀ + H > Δh 时按 Δh - h₀ 精确截断有效跨度', () => {
    // Δh = 2.5, h₀ = 1.0, H = 2.0 => 最大液位 3.0 > 2.5，物理有效跨度仅 1.5 m
    const res = calculateLevel(Object.assign({}, flangeForm, { minLevel: '1', levelSpan: '2', tapGap: '2.5' }), 'flange');
    assert.strictEqual(res.errorList.length, 0);
    assert.strictEqual(res.result.levelSpanTruncated, true);
    close(res.result.effectiveLevelSpan, 1.5, '有效量程跨度应为 Δh - h₀ = 1.5 m');
    close(res.result.processSpan, 1000 * GRAVITY * 1.5 / 1000, '差压量程应按 1.5 m 计算');
    assert(res.warnings.some((w) => w.indexOf('Δh − h₀') >= 0));
});

test('6. [P0] h₀ >= Δh 时应直接报错拦截', () => {
    const res = calculateLevel(Object.assign({}, flangeForm, { minLevel: '2.5', tapGap: '2.5' }), 'flange');
    assert.strictEqual(res.result, null);
    assert(res.errors.minLevel);
});

test('7. [P0] 重介质密度上限扩展至 20000 kg/m³（如水银 13534）', () => {
    const res = calculateLevel(Object.assign({}, flangeForm, { processDensity: '13534' }), 'flange');
    assert.strictEqual(res.errorList.length, 0);
    close(res.result.processSpan, 13534 * GRAVITY * 2 / 1000);
});

test('8. [P1] 负压/真空工况下变送器高装触发防汽化与低于绝对零压报警', () => {
    // 操作压力 -85 kPa(g)，变送器装在高压口上方 2 m (hH = -2) => 高压本体静压 = -85 - 950*g*2/1000 ≈ -103.63 kPa(g) < -101.325
    const res = calculateLevel(Object.assign({}, flangeForm, {
        operatingPressure: '-85',
        hpColumn: '-2',
        staticMin: '-100',
    }), 'flange');
    assert.strictEqual(res.errorList.length, 0);
    assert.strictEqual(res.result.staticCheck.pass, false);
    assert.strictEqual(res.result.staticCheck.belowAbsoluteZero, true);
    assert(res.result.staticCheck.minAbsPressure <= 0);
    assert(res.warnings.some((w) => w.indexOf('绝对真空极限') >= 0));

    // 中度真空（未低于绝对零压，但存在汽化风险）
    const mildVac = calculateLevel(Object.assign({}, flangeForm, {
        operatingPressure: '-60',
        hpColumn: '0.5',
        staticMin: '-100',
    }), 'flange');
    assert.strictEqual(mildVac.result.staticCheck.pass, true);
    assert.strictEqual(mildVac.result.staticCheck.hasVacuumRisk, true);
    close(mildVac.result.staticCheck.minAbsPressure, -60 + ATM_PRESSURE);
    assert(mildVac.warnings.some((w) => w.indexOf('防汽化提示') >= 0));
});

test('9. [P1] 隔膜单法兰：敞口直装无需填充液密度且操作压力恒为 0', () => {
    const openDirectForm = Object.assign({}, flangeForm, {
        fillDensity: '',
        tapGap: '',
        hpColumn: '2',
        operatingPressure: '500', // 敞口模式应强制忽略并取 0
        minLevel: '0.5',
    });
    const res = calculateLevel(openDirectForm, 'single-flange', {
        singleFlangeType: 'open-vented',
        singleFlangeDirectMount: true,
    });
    assert.strictEqual(res.errorList.length, 0, '敞口直装不填填充液密度不应报错');
    close(res.result.hpColumn, 0);
    close(res.result.lpColumn, 0);
    close(res.result.migration, 1000 * GRAVITY * 0.5 / 1000);
    close(res.result.staticCheck.lpStatic, 0, '敞口容器低压侧静压应为 0');
    close(res.result.staticCheck.hpStatic, 1000 * GRAVITY * 2.5 / 1000, '敞口容器高压静压不含外加操作压力');
});

test('10. [P1] 隔膜单法兰：敞口毛细管远传计入 hH 迁移与本体静压', () => {
    const res = calculateLevel(Object.assign({}, flangeForm, {
        minLevel: '0',
        levelSpan: '2',
        hpColumn: '1.2',
        fillDensity: '950',
    }), 'single-flange', {
        singleFlangeType: 'open-vented',
        singleFlangeDirectMount: false,
    });
    assert.strictEqual(res.errorList.length, 0);
    const expectedCap = 950 * GRAVITY * 1.2 / 1000;
    close(res.result.migration, expectedCap, '远传单法兰迁移量应含毛细管液柱');
    assert.strictEqual(res.result.migrationType, '正迁移');
    close(res.result.staticCheck.hpBodyMax, 1000 * GRAVITY * 2 / 1000 + expectedCap);
});

test('11. [P1] 隔膜单法兰：密闭带压容器接气相引压管（干/湿式）', () => {
    const wetClosed = calculateLevel(Object.assign({}, flangeForm, {
        minLevel: '0',
        levelSpan: '2',
        tapGap: '2.5',
        condensateDensity: '1000',
        operatingPressure: '300',
    }), 'single-flange', {
        singleFlangeType: 'closed-gas-leg',
        singleFlangeDirectMount: true,
        condensateEnabled: true,
    });
    assert.strictEqual(wetClosed.errorList.length, 0);
    close(wetClosed.result.lpColumn, 2.5);
    close(wetClosed.result.migration, -1000 * GRAVITY * 2.5 / 1000);
    close(wetClosed.result.staticCheck.lpStatic, 300);

    const dryClosed = calculateLevel(Object.assign({}, flangeForm, {
        minLevel: '0',
        levelSpan: '2',
        tapGap: '2.5',
        operatingPressure: '300',
    }), 'single-flange', {
        singleFlangeType: 'closed-gas-leg',
        singleFlangeDirectMount: true,
        condensateEnabled: false,
    });
    close(dryClosed.result.lpColumn, 0);
    close(dryClosed.result.migration, 0);
});

test('12. [P1] 气相/轻相密度（高压汽包或液-液界面工况）', () => {
    // 液-液界面：重相水 1000，轻相油 750，Δh = 2.0，h₀ = 0.2，H = 1.5，双法兰填充液 950
    const res = calculateLevel(Object.assign({}, flangeForm, {
        processDensity: '1000',
        gasDensity: '750',
        minLevel: '0.2',
        levelSpan: '1.5',
        tapGap: '2.0',
        hpColumn: '1.0',
        fillDensity: '950',
    }), 'flange');
    assert.strictEqual(res.errorList.length, 0);
    close(res.result.processSpan, (1000 - 750) * GRAVITY * 1.5 / 1000, '界面差压量程');
    const expectedProcessZero = (1000 * 0.2 + 750 * 1.8) * GRAVITY / 1000;
    const expectedMigration = expectedProcessZero - 950 * GRAVITY * 2.0 / 1000;
    close(res.result.migration, expectedMigration, '界面零点迁移量');

    // 气相密度 >= 介质密度应报错
    const invalidGas = calculateLevel(Object.assign({}, flangeForm, {
        processDensity: '800',
        gasDensity: '800',
    }), 'flange');
    assert(invalidGas.errors.gasDensity);
});

test('13. [P2] 仪表位号与工程计算书（文本 & HTML）完整生成', () => {
    const calc = calculateLevel(flangeForm, 'flange');
    const fileName = buildDefaultFileName(calc, 'pdf');
    assert(fileName.startsWith('LT-1001_差压液位计算书_'));
    assert(fileName.endsWith('.pdf'));

    const text = buildPlainTextReport(calc, { generatedAt: '2026-12-04 07:30' });
    assert(text.indexOf('LT-1001') >= 0);
    assert(text.indexOf('脱硫塔 / 循环水') >= 0);
    assert(text.indexOf('【三、完整计算过程】') >= 0);
    assert(text.indexOf('【四、膜片与变送器本体静压核验') >= 0);

    const html = buildHtmlReport(calc, { generatedAt: '2026-12-04 07:30' });
    assert(html.indexOf('<!DOCTYPE html>') === 0);
    assert(html.indexOf('LT-1001') >= 0);
    assert(html.indexOf('差压液位计选型与迁移计算书') >= 0);
    assert(html.indexOf('膜片与变送器本体静压及防汽化核验') >= 0);
    assert(html.indexOf('编制：') >= 0);
});

console.log('PASS: 全部 ' + passed + ' 组 P0/P1/P2 回归测试通过');
