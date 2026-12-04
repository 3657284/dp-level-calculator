(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.LevelCalculator = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const GRAVITY = 9.80665;
    const ATM_PRESSURE = 101.325;
    const MIN_GAUGE_PRESSURE = -ATM_PRESSURE;

    const LABELS = {
        processDensity: '介质密度',
        gasDensity: '气相/轻相密度',
        minLevel: '最小液位高度',
        levelSpan: '液位测量跨度',
        tapGap: '高低取压口高差',
        hpColumn: '高压侧液柱高度',
        fillDensity: '毛细管填充液密度',
        isolDensity: '高压侧引压液/隔离液密度',
        condensateDensity: '负压侧冷凝液密度',
        operatingPressure: '设备操作压力',
        staticMin: '允许静压下限',
        staticMax: '允许静压上限',
    };

    const MODE_LABELS = {
        flange: '隔膜双法兰',
        'single-flange': '隔膜单法兰',
        impulse: '引压管',
    };

    const SINGLE_FLANGE_TYPE_LABELS = {
        'open-vented': '敞口/常压容器（低压侧通大气）',
        'closed-gas-leg': '密闭带压容器（低压侧接气相引压管）',
    };

    function numberValue(value) {
        if (value === null || value === undefined || String(value).trim() === '') {
            return NaN;
        }
        return Number(value);
    }

    function fixed(value, digits) {
        return Number(value).toFixed(digits === undefined ? 3 : digits);
    }

    function addError(errors, errorList, field, message) {
        if (!errors[field]) {
            errors[field] = message;
            errorList.push(message);
        }
    }

    function validateNumber(form, field, errors, errorList, min, max, allowMinEqual) {
        const value = numberValue(form[field]);
        if (!Number.isFinite(value)) {
            addError(errors, errorList, field, '请输入' + LABELS[field]);
            return value;
        }
        if ((allowMinEqual ? value < min : value <= min) || value > max) {
            const lower = allowMinEqual ? min + '（含）' : min + '（不含）';
            addError(errors, errorList, field, LABELS[field] + '应在 ' + lower + ' 至 ' + max + ' 之间');
        }
        return value;
    }

    function validateOptionalNonNegative(form, field, errors, errorList, max) {
        const raw = form[field];
        if (raw === null || raw === undefined || String(raw).trim() === '') {
            return 0;
        }
        return validateNumber(form, field, errors, errorList, 0, max, true);
    }

    function normalizeOptions(mode, optionsOrCondensate) {
        if (typeof optionsOrCondensate === 'boolean') {
            return {
                condensateEnabled: optionsOrCondensate,
                singleFlangeType: 'open-vented',
                singleFlangeDirectMount: true,
            };
        }
        const opts = optionsOrCondensate || {};
        return {
            condensateEnabled: opts.condensateEnabled !== undefined
                ? Boolean(opts.condensateEnabled)
                : (mode === 'impulse'),
            singleFlangeType: opts.singleFlangeType === 'closed-gas-leg' ? 'closed-gas-leg' : 'open-vented',
            singleFlangeDirectMount: opts.singleFlangeDirectMount !== undefined
                ? Boolean(opts.singleFlangeDirectMount)
                : true,
        };
    }

    function calculateLevel(form, mode, optionsOrCondensate) {
        const safeForm = form || {};
        const opts = normalizeOptions(mode, optionsOrCondensate);
        const errors = {};
        const errorList = [];
        const warnings = [];

        const isFlange = mode === 'flange';
        const isSingleFlange = mode === 'single-flange';
        const isImpulse = mode === 'impulse';
        const isOpenSingleFlange = isSingleFlange && opts.singleFlangeType === 'open-vented';
        const isClosedSingleFlange = isSingleFlange && opts.singleFlangeType === 'closed-gas-leg';
        const isDirectMount = isSingleFlange && opts.singleFlangeDirectMount;

        const hasStaticCheck = isFlange || isSingleFlange;
        const hasCapillary = isFlange || (isSingleFlange && !isDirectMount);
        const hasTapGap = isFlange || isImpulse || isClosedSingleFlange;
        const hasHpColumn = isFlange || isImpulse || !isDirectMount;
        const hasCondensate = (isImpulse || isClosedSingleFlange) && opts.condensateEnabled;

        const tagNo = String(safeForm.tagNo || '').trim();
        const mediumName = String(safeForm.mediumName || '').trim();

        const processDensity = validateNumber(safeForm, 'processDensity', errors, errorList, 0, 20000, false);
        const gasDensity = hasTapGap
            ? validateOptionalNonNegative(safeForm, 'gasDensity', errors, errorList, 20000)
            : 0;

        if (Number.isFinite(processDensity) && Number.isFinite(gasDensity) && gasDensity >= processDensity) {
            addError(errors, errorList, 'gasDensity', '气相/轻相密度必须小于介质密度');
        }

        const minLevel = validateNumber(safeForm, 'minLevel', errors, errorList, 0, 100, true);
        const levelSpan = validateNumber(safeForm, 'levelSpan', errors, errorList, 0, 100, false);
        const tapGap = hasTapGap
            ? validateNumber(safeForm, 'tapGap', errors, errorList, 0, 100, false)
            : 0;

        if (hasTapGap && Number.isFinite(minLevel) && Number.isFinite(tapGap) && minLevel >= tapGap) {
            addError(errors, errorList, 'minLevel', '最小液位 h₀ 必须小于高低取压口高差 Δh，否则液位全程高于低压取压口无法产生有效差压');
        }

        const hpColumn = hasHpColumn
            ? validateNumber(safeForm, 'hpColumn', errors, errorList, -100, 100, true)
            : 0;

        let fillOrIsolDensity = 0;
        if (isFlange || (isSingleFlange && !isDirectMount)) {
            fillOrIsolDensity = validateNumber(safeForm, 'fillDensity', errors, errorList, 0, 20000, false);
        } else if (isImpulse) {
            fillOrIsolDensity = validateNumber(safeForm, 'isolDensity', errors, errorList, 0, 20000, false);
        }

        const condensateDensity = hasCondensate
            ? validateNumber(safeForm, 'condensateDensity', errors, errorList, 0, 20000, false)
            : 0;

        const operatingPressure = hasStaticCheck
            ? (isOpenSingleFlange
                ? 0
                : validateNumber(safeForm, 'operatingPressure', errors, errorList, MIN_GAUGE_PRESSURE, 100000, true))
            : 0;

        const staticMin = hasStaticCheck
            ? validateNumber(safeForm, 'staticMin', errors, errorList, MIN_GAUGE_PRESSURE, 100000, true)
            : 0;
        const staticMax = hasStaticCheck
            ? validateNumber(safeForm, 'staticMax', errors, errorList, MIN_GAUGE_PRESSURE, 100000, true)
            : 0;

        if (hasStaticCheck && Number.isFinite(staticMin) && Number.isFinite(staticMax) && staticMax <= staticMin) {
            addError(errors, errorList, 'staticMax', '允许静压上限必须大于下限');
        }

        if (errorList.length > 0) {
            return { errors: errors, errorList: errorList, warnings: warnings, result: null };
        }

        // 1. 两侧等效液柱高度
        const effectiveHpColumn = hasHpColumn ? hpColumn : 0;
        const lpColumn = (isFlange || hasCondensate) ? (effectiveHpColumn + tapGap) : 0;

        // 2. 有效液位跨度与差压量程
        const maxLevel = minLevel + levelSpan;
        const levelSpanTruncated = hasTapGap && maxLevel > tapGap;
        const effectiveLevelSpan = levelSpanTruncated ? (tapGap - minLevel) : levelSpan;
        const effectiveDensity = processDensity - gasDensity;
        const processSpan = effectiveDensity * GRAVITY * effectiveLevelSpan / 1000;

        // 3. 零点迁移量
        const gasZeroHead = (hasTapGap && gasDensity > 0)
            ? gasDensity * GRAVITY * (tapGap - minLevel) / 1000
            : 0;
        const liquidZeroHead = processDensity * GRAVITY * minLevel / 1000;
        const processZero = liquidZeroHead + gasZeroHead;
        const hpLegPressure = fillOrIsolDensity * GRAVITY * effectiveHpColumn / 1000;
        const lpLegPressure = isFlange
            ? fillOrIsolDensity * GRAVITY * lpColumn / 1000
            : (hasCondensate ? condensateDensity * GRAVITY * lpColumn / 1000 : 0);

        const migration = processZero + hpLegPressure - lpLegPressure;
        const lrv = migration;
        const urv = migration + processSpan;
        const migrationType = Math.abs(migration) < 1e-7
            ? '无迁移'
            : (migration > 0 ? '正迁移' : '负迁移');

        const migrationRatio = processSpan > 0 ? Math.abs(migration) / processSpan : 0;
        const maxRangeRatio = processSpan > 0 ? Math.max(Math.abs(lrv), Math.abs(urv)) / processSpan : 0;

        // 4. 膜片与变送器本体静压及防汽化核验
        let staticCheck = null;
        if (hasStaticCheck) {
            const maxLevelEffective = minLevel + effectiveLevelSpan;
            const hpTapMin = operatingPressure + processZero;
            const hpTapMax = operatingPressure + (
                hasTapGap && gasDensity > 0
                    ? (processDensity * maxLevelEffective + gasDensity * Math.max(0, tapGap - maxLevelEffective)) * GRAVITY / 1000
                    : processDensity * GRAVITY * maxLevel / 1000
            );
            const lpTap = isOpenSingleFlange ? 0 : operatingPressure;

            const points = [
                {
                    key: 'hpTapMin',
                    label: '高压侧取压口（最小液位 h₀）',
                    value: hpTapMin,
                },
                {
                    key: 'hpTapMax',
                    label: '高压侧取压口（最大液位）',
                    value: hpTapMax,
                },
                {
                    key: 'lpTap',
                    label: isOpenSingleFlange ? '低压侧（大气侧）' : '低压侧取压口（气相）',
                    value: lpTap,
                },
            ];

            let hpBodyMin = null;
            let hpBodyMax = null;
            let lpBody = null;

            if (hasCapillary) {
                hpBodyMin = hpTapMin + hpLegPressure;
                hpBodyMax = hpTapMax + hpLegPressure;
                points.push({
                    key: 'hpBodyMin',
                    label: '高压侧变送器本体（最小液位，含毛细管液柱）',
                    value: hpBodyMin,
                });
                points.push({
                    key: 'hpBodyMax',
                    label: '高压侧变送器本体（最大液位，含毛细管液柱）',
                    value: hpBodyMax,
                });
            }

            if (isFlange) {
                lpBody = lpTap + lpLegPressure;
                points.push({
                    key: 'lpBody',
                    label: '低压侧变送器本体（含毛细管液柱）',
                    value: lpBody,
                });
            }

            const evaluatedPoints = points.map(function (pt) {
                const absValue = pt.value + ATM_PRESSURE;
                const inRange = pt.value >= staticMin && pt.value <= staticMax;
                const validVacuum = absValue > 0;
                const pass = inRange && validVacuum;
                let status = '在允许范围内';
                if (!validVacuum) {
                    status = '低于绝对真空极限（必然汽化）';
                } else if (pt.value < staticMin) {
                    status = '低于允许下限';
                } else if (pt.value > staticMax) {
                    status = '超过允许上限';
                }
                return {
                    key: pt.key,
                    label: pt.label,
                    value: pt.value,
                    valueText: fixed(pt.value),
                    absValue: absValue,
                    absText: fixed(absValue),
                    pass: pass,
                    status: status,
                };
            });

            const minStatic = Math.min.apply(null, evaluatedPoints.map(function (p) { return p.value; }));
            const maxStatic = Math.max.apply(null, evaluatedPoints.map(function (p) { return p.value; }));
            const minAbsPressure = minStatic + ATM_PRESSURE;
            const allPass = evaluatedPoints.every(function (p) { return p.pass; });
            const hasVacuumRisk = minStatic < 0;
            const belowAbsoluteZero = minAbsPressure <= 0;

            staticCheck = {
                hpStatic: hpTapMax,
                hpStaticMin: hpTapMin,
                lpStatic: lpTap,
                hpBodyMin: hpBodyMin,
                hpBodyMax: hpBodyMax,
                lpBody: lpBody,
                hpStaticText: fixed(hpTapMax),
                lpStaticText: fixed(lpTap),
                minStatic: minStatic,
                maxStatic: maxStatic,
                minStaticText: fixed(minStatic),
                maxStaticText: fixed(maxStatic),
                minAbsPressure: minAbsPressure,
                minAbsText: fixed(minAbsPressure),
                hasCapillary: hasCapillary,
                hasVacuumRisk: hasVacuumRisk,
                belowAbsoluteZero: belowAbsoluteZero,
                points: evaluatedPoints,
                pass: allPass,
                status: allPass ? '静压核验通过' : '静压核验未通过',
                rangeText: fixed(staticMin) + ' ～ ' + fixed(staticMax) + ' kPa(g)',
                note: hasCapillary
                    ? '已同时校核取压口膜片与变送器本体（计入毛细管填充液柱）在最小/最大液位下的静压及最低绝压。'
                    : '直装单法兰无长毛细管，已校核膜片在最小/最大液位下的静压。',
            };

            if (!allPass) {
                warnings.push('静压核验未通过：存在测点超出允许静压范围或低于绝对真空极限，请调整变送器安装高度或重新选型。');
            }
            if (belowAbsoluteZero) {
                warnings.push('高危提示：系统局部计算表压低于绝对真空极限 -101.325 kPa(g)，毛细管填充液必然汽化脱空，请降低变送器安装高度。');
            } else if (hasVacuumRisk && hasCapillary) {
                warnings.push('防汽化提示：系统最低绝压为 ' + fixed(minAbsPressure) + ' kPa(a)（处于负压/真空状态），请核对毛细管填充液在最高工艺及环境温度下的饱和蒸汽压曲线，防止汽化导致漂移或膜片损坏。');
            }
        }

        // 5. 工程预警与提示
        if (levelSpanTruncated) {
            warnings.push(
                '最大液位 h₀ + H = ' + fixed(maxLevel) + ' m 超过低压取压口高差 Δh = ' + fixed(tapGap) + ' m，'
                + '超出低压口后高低取压口同时淹没，差压不再变化；有效差压量程已按 Δh − h₀ = ' + fixed(effectiveLevelSpan)
                + ' m 截断计算。工程设计建议增大取压口高差 Δh，避免满液位失真或介质倒灌负压侧。'
            );
        }

        if (isFlange && effectiveHpColumn < 0) {
            warnings.push('双法兰变送器高于高压取压口（hH < 0）：虽然两侧同种填充液时 hH 在迁移公式中相互抵消，但会拉低毛细管内部静压，高温或负压工况下存在填充液汽化风险，通常建议变送器装于下法兰下方。');
        } else if ((!isSingleFlange && effectiveHpColumn < 0) || (hasCapillary && effectiveHpColumn < 0) || lpColumn < 0) {
            warnings.push('存在负液柱高度（变送器高于相应取压口），公式已按有符号高度计算，请核对现场安装方向与防排空/防汽化措施。');
        }

        if (migrationRatio > 2) {
            warnings.push('迁移比 |ΔP₀| / ΔPspan = ' + fixed(migrationRatio, 2) + '（超过 2 倍量程），请重点核查变送器膜盒允许迁移极限（LRL/URL）、量程比与测量精度。');
        }

        if (urv < lrv) {
            warnings.push('校验失败：量程上限小于下限。');
        }

        // 6. 生成完整分步计算过程
        const lpDensity = isFlange ? fillOrIsolDensity : condensateDensity;
        const lpDescription = isOpenSingleFlange
            ? '大气（敞口常压，液柱压力取 0）'
            : isFlange
                ? '毛细管填充液'
                : hasCondensate
                    ? '负压侧冷凝液'
                    : '干式气相侧（液柱压力取 0）';

        const modeDetailLabel = isSingleFlange
            ? MODE_LABELS[mode] + ' · ' + SINGLE_FLANGE_TYPE_LABELS[opts.singleFlangeType] + (isDirectMount ? ' · 直装' : ' · 毛细管远传')
            : isImpulse
                ? MODE_LABELS[mode] + ' · ' + (opts.condensateEnabled ? '湿式负压侧' : '干式负压侧')
                : MODE_LABELS[mode];

        const steps = [
            {
                title: '1. 确定两侧等效液柱高度',
                formula: isOpenSingleFlange
                    ? (isDirectMount ? '敞口直装单法兰：hH = 0，hL = 0' : '敞口远传单法兰：hH 按实测，低压侧通大气 hL = 0')
                    : (isFlange || hasCondensate)
                        ? 'hL = hH + Δh'
                        : '干式负压侧：hL = 0',
                value: 'hH = ' + fixed(effectiveHpColumn) + ' m；hL = ' + fixed(lpColumn) + ' m',
            },
            {
                title: '2. 计算有效差压量程 ΔPspan',
                formula: (gasDensity > 0
                    ? 'ΔPspan = (ρ介质 − ρ气) × g × H_eff / 1000'
                    : 'ΔPspan = ρ介质 × g × H_eff / 1000')
                    + (levelSpanTruncated ? '（h₀ + H > Δh，H_eff = Δh − h₀）' : '（H_eff = H）'),
                value: (gasDensity > 0
                    ? '(' + fixed(processDensity, 1) + ' − ' + fixed(gasDensity, 1) + ')'
                    : fixed(processDensity, 1))
                    + ' × ' + GRAVITY + ' × ' + fixed(effectiveLevelSpan) + ' / 1000 = ' + fixed(processSpan) + ' kPa',
            },
            {
                title: '3. 计算最小液位时差压（零点迁移量 ΔP₀）',
                formula: gasDensity > 0 && hasTapGap
                    ? 'ΔP₀ = [ρ介质·h₀ + ρ气·(Δh − h₀)]·g/1000 + ρH·g·hH/1000 − ρL·g·hL/1000'
                    : 'ΔP₀ = ρ介质·g·h₀/1000 + ρH·g·hH/1000 − ρL·g·hL/1000',
                value: fixed(processZero) + ' + ' + fixed(hpLegPressure) + ' − ' + fixed(lpLegPressure) + ' = ' + fixed(migration) + ' kPa'
                    + (isFlange ? '（注：双法兰同种填充液时，hH 在两侧毛细管中相互抵消）' : ''),
            },
            {
                title: '4. 确定变送器调校范围与迁移比',
                formula: 'LRV = ΔP₀；URV = ΔP₀ + ΔPspan；迁移比 = |ΔP₀| / ΔPspan',
                value: 'LRV = ' + fixed(lrv) + ' kPa；URV = ' + fixed(urv) + ' kPa；迁移比 = ' + fixed(migrationRatio, 2) + '（' + migrationType + '）',
            },
        ];

        if (staticCheck) {
            steps.push({
                title: '5. 核验膜片及变送器本体静压与防汽化裕度',
                formula: hasCapillary
                    ? 'P取压口 = P操作 + P液柱；P本体 = P取压口 + ρ填充·g·h/1000；P绝 = P表 + 101.325'
                    : 'PH = P操作 + ρ介质·g·h/1000；PL = P操作；P绝 = P表 + 101.325',
                value: '系统静压范围 ' + staticCheck.minStaticText + ' ～ ' + staticCheck.maxStaticText
                    + ' kPa(g)（最低绝压 ' + staticCheck.minAbsText + ' kPa(a)），结论：' + staticCheck.status,
            });
        }

        // 7. 输入参数汇总
        const inputs = [];
        if (tagNo) {
            inputs.push({ label: '仪表位号 Tag No.', value: tagNo });
        }
        if (mediumName) {
            inputs.push({ label: '设备/介质名称', value: mediumName });
        }
        inputs.push({ label: '安装与计算类型', value: modeDetailLabel });
        inputs.push({ label: '介质密度 ρ介质', value: fixed(processDensity, 1) + ' kg/m³' });
        if (hasTapGap) {
            inputs.push({ label: '气相/轻相密度 ρ气', value: fixed(gasDensity, 1) + ' kg/m³' + (gasDensity === 0 ? '（忽略气相密度）' : '') });
        }
        inputs.push({
            label: '最小液位 h₀',
            value: fixed(minLevel) + ' m（' + (isSingleFlange ? '相对膜片中心' : '相对高压取压口') + '）',
        });
        inputs.push({ label: '液位跨度 H', value: fixed(levelSpan) + ' m' + (levelSpanTruncated ? '（有效截断为 ' + fixed(effectiveLevelSpan) + ' m）' : '') });
        if (hasTapGap) {
            inputs.push({ label: '取压口高差 Δh', value: fixed(tapGap) + ' m（低压口高于高压口）' });
        }
        inputs.push({
            label: '高压侧液柱 hH',
            value: fixed(effectiveHpColumn) + ' m（' + (isDirectMount ? '直装无毛细管' : '变送器低于取压口为正') + '）',
        });
        if (isFlange || (isSingleFlange && !isDirectMount)) {
            inputs.push({ label: '毛细管填充液密度 ρH', value: fixed(fillOrIsolDensity, 1) + ' kg/m³' });
        } else if (isImpulse) {
            inputs.push({ label: '高压侧引压液/隔离液密度 ρH', value: fixed(fillOrIsolDensity, 1) + ' kg/m³' });
        }
        inputs.push({
            label: '低压侧介质',
            value: lpDescription + ((isFlange || hasCondensate) ? '，' + fixed(lpDensity, 1) + ' kg/m³' : ''),
        });
        if (staticCheck) {
            inputs.push({
                label: '设备操作压力 P操作',
                value: fixed(operatingPressure) + ' kPa(g)' + (isOpenSingleFlange ? '（敞口常压）' : ''),
            });
            inputs.push({ label: '允许静压范围', value: staticCheck.rangeText });
        }

        return {
            errors: errors,
            errorList: errorList,
            warnings: warnings,
            result: {
                tagNo: tagNo,
                mediumName: mediumName,
                mode: mode,
                modeDetailLabel: modeDetailLabel,
                options: opts,
                processDensity: processDensity,
                gasDensity: gasDensity,
                effectiveDensity: effectiveDensity,
                minLevel: minLevel,
                levelSpan: levelSpan,
                tapGap: tapGap,
                effectiveLevelSpan: effectiveLevelSpan,
                levelSpanTruncated: levelSpanTruncated,
                processSpan: processSpan,
                processZero: processZero,
                hpLegPressure: hpLegPressure,
                lpLegPressure: lpLegPressure,
                migration: migration,
                migrationRatio: migrationRatio,
                maxRangeRatio: maxRangeRatio,
                lrv: lrv,
                urv: urv,
                hpColumn: effectiveHpColumn,
                lpColumn: lpColumn,
                processSpanText: fixed(processSpan),
                migrationText: fixed(migration),
                migrationRatioText: fixed(migrationRatio, 2),
                lrvText: fixed(lrv),
                urvText: fixed(urv),
                rangeText: fixed(lrv) + ' ～ ' + fixed(urv) + ' kPa',
                migrationType: migrationType,
                steps: steps,
                inputs: inputs,
                staticCheck: staticCheck,
            },
        };
    }

    return {
        GRAVITY: GRAVITY,
        ATM_PRESSURE: ATM_PRESSURE,
        MIN_GAUGE_PRESSURE: MIN_GAUGE_PRESSURE,
        MODE_LABELS: MODE_LABELS,
        SINGLE_FLANGE_TYPE_LABELS: SINGLE_FLANGE_TYPE_LABELS,
        calculateLevel: calculateLevel,
    };
});
