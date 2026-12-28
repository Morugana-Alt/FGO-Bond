// 优化器必须按形态计算特性：再临 2 才出现的特性不能算到再临 1 头上，
// 灵衣特性也不能和基础特性同时生效。这里在数据层一次性算好每个形态的
// 完整特性集与 Cost，前端只做读取。

const FORM_ATTRIBUTE_MAP = {
    sky: 'attributeSky',
    earth: 'attributeEarth',
    human: 'attributeHuman',
    star: 'attributeStar',
    beast: 'attributeBeast'
};
const ATTRIBUTE_TRAIT_NAMES = new Set(Object.values(FORM_ATTRIBUTE_MAP));

// 战斗形象分组：灵基再临的 5 个状态里，真正换战斗形象的只有 3 次（0 / 1&2 / 3&4）
const BATTLE_FORMS = [
    {states: [0], name: '第一阶段'},
    {states: [1, 2], name: '第二阶段'},
    {states: [3, 4], name: '第三阶段'}
];

function toTraitNames(list) {
    const names = [];
    for (const item of list || []) {
        const name = typeof item === 'string' ? item : (item && item.name);
        if (name) names.push(name);
    }
    return names;
}

// 形态的 attribute 覆盖（如玛修某些灵衣是 human 而不是 earth）
function applyAttributeOverride(traits, attribute) {
    const mapped = FORM_ATTRIBUTE_MAP[attribute];
    if (!mapped) return traits;
    return [...traits.filter(name => !ATTRIBUTE_TRAIT_NAMES.has(name)), mapped];
}

/**
 * 构建单个从者的形态列表
 * @param {Object} basicServant - basic_servant.json 中的从者（带 costume 名称/id）
 * @param {Object} fullServant - nice_servants_full.json 中的从者（带 ascensionAdd）
 * @param {number} nowSeconds - 当前时间（秒），用于过滤已过期的 traitAdd
 * @returns {Array<{k:string,n:string,c:number,t:string[]}>}
 */
function buildServantForms(basicServant, fullServant, nowSeconds = Math.floor(Date.now() / 1000)) {
    if (!basicServant && !fullServant) return [];

    const baseTraits = toTraitNames((basicServant && basicServant.traits) || (fullServant && fullServant.traits));
    const alwaysTraits = [];
    for (const item of (fullServant && fullServant.traitAdd) || []) {
        if (item.eventId !== 0) continue;
        if (item.endedAt && item.endedAt < nowSeconds) continue;
        alwaysTraits.push(...toTraitNames(item.trait));
    }
    const baseSet = [...new Set([...baseTraits, ...alwaysTraits])];

    const ascensionAdd = (fullServant && fullServant.ascensionAdd) || {};
    const ascensionTraits = (ascensionAdd.individuality && ascensionAdd.individuality.ascension) || {};
    const ascensionAttr = (ascensionAdd.attribute && ascensionAdd.attribute.ascension) || {};
    const ascensionCost = (ascensionAdd.overwriteCost && ascensionAdd.overwriteCost.ascension) || {};
    const costumeTraits = (ascensionAdd.individuality && ascensionAdd.individuality.costume) || {};
    const costumeAttr = (ascensionAdd.attribute && ascensionAdd.attribute.costume) || {};
    const costumeCost = (ascensionAdd.overwriteCost && ascensionAdd.overwriteCost.costume) || {};
    const baseCost = Number((fullServant && fullServant.cost) ?? (basicServant && basicServant.cost) ?? 0);
    const servantId = (basicServant && basicServant.id) ?? (fullServant && fullServant.id);
    const narrowFigure = (fullServant && fullServant.extraAssets && fullServant.extraAssets.narrowFigure) || {};
    const narrowAscension = narrowFigure.ascension || {};
    const narrowCostume = narrowFigure.costume || {};

    const buildFormImage = (key) => {
        if (!servantId) return undefined;
        return `/images/servants/nf_${servantId}_${key.replace(':', '_')}.png`;
    };
    const hasNarrowFigure = (url) => typeof url === 'string' && url.length > 0;

    const forms = [];

    // 灵基再临可以升 4 次，但实际战斗形象只有 3 套：状态 0 / 1&2 / 3&4
    // （数据里 key4 恒等于 key3，key1 与 key2 的特性也恒相同）。特性跟着战斗形象走，
    // 所以这里按三套形象建形态，名字直接叫「第一阶段 / 第二阶段 / 第三阶段」。
    for (const battleForm of BATTLE_FORMS) {
        const states = battleForm.states;
        // 该套形象下第一个有数据的再临状态作代表；整组都没有数据就取组内第一个状态
        const representative = states
            .map(String)
            .find(key => ascensionTraits[key] !== undefined || ascensionAttr[key] !== undefined || ascensionCost[key] !== undefined)
            || String(states[0]);
        const extraTraits = toTraitNames(ascensionTraits[representative]);
        const traits = applyAttributeOverride([...new Set([...baseSet, ...extraTraits])], ascensionAttr[representative]);
        const cost = ascensionCost[representative] !== undefined ? Number(ascensionCost[representative]) : baseCost;
        const form = {k: `asc${representative}`, n: battleForm.name, c: cost, t: traits};
        const imageUrl = narrowAscension[String(Math.min(Number(representative) + 1, 4))];
        if (hasNarrowFigure(imageUrl)) {
            form.img = buildFormImage(form.k);
            form.remoteImg = imageUrl;
        }
        forms.push(form);
    }

    // 灵衣：costume 的 key 是 basic 数据的 costume 键，特性表是完整集合
    for (const costumeKey of Object.keys(costumeTraits)) {
        const extraTraits = toTraitNames(costumeTraits[costumeKey]);
        const traits = applyAttributeOverride([...new Set([...baseSet, ...extraTraits])], costumeAttr[costumeKey]);
        const basicCostume = basicServant && basicServant.costume && basicServant.costume[costumeKey];
        const costumeId = basicCostume && basicCostume.id;
        // overwriteCost 的键是 costume.id，不是 costume 集合键
        const cost = (costumeId !== undefined && costumeCost[String(costumeId)] !== undefined)
            ? Number(costumeCost[String(costumeId)])
            : baseCost;
        const name = basicCostume && basicCostume.shortName ? basicCostume.shortName.trim() : '';
        const form = { k: `cos:${costumeKey}`, n: name || '灵衣', c: cost, t: traits };
        if (hasNarrowFigure(narrowCostume[costumeKey])) {
            form.img = buildFormImage(form.k);
            form.remoteImg = narrowCostume[costumeKey];
        }
        forms.push(form);
    }

    // 特性与 Cost 完全相同的形态只保留一个（再临优先于灵衣）
    const seen = new Set();
    return forms.filter(form => {
        const signature = `${form.c}|${form.t.slice().sort().join(',')}`;
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
    });
}
export {buildServantForms}
