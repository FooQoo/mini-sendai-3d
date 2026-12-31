// Generates the contents of data/ for the Sendai area.
//
//   node scripts/sendai/gen-data.mjs
//
// Real data: the departure and arrival time of every subway train (Sendai City
// open data, CC BY 4.0, as of 2023-07-01). The times at the stations in between
// follow the pattern of the first train of the day (within a minute or so).
//
// Estimated data: JR East and Sendai Airport Transit trains. Only the number of
// trains per hour on weekdays is known, so they are spread evenly within each
// hour. Their train type says so, and is shown wherever a train is described.
//
// See data/README.md for the sources.
import fs from 'node:fs';

const stationTable = JSON.parse(fs.readFileSync('scripts/sendai/stations.json', 'utf8'));
const subwayTimes = JSON.parse(fs.readFileSync('scripts/sendai/subway-times.json', 'utf8'));
const trackFile = 'scripts/sendai/tracks.json';
const tracks = fs.existsSync(trackFile) ? JSON.parse(fs.readFileSync(trackFile, 'utf8')) : {};

const words = string => string.split(' ');
const numbers = string => words(string).map(Number);

const railways = [{
    id: 'SendaiSubway.Namboku',
    title: {ja: '地下鉄南北線', en: 'Namboku Line'},
    color: '#1FA35B',
    altitude: -1,
    // Stations on or above the ground
    ground: ['泉中央', '八乙女', '黒松', '富沢'],
    stations: words('泉中央 八乙女 黒松 旭ケ丘 台原 北仙台 北四番丁 勾当台公園 広瀬通 仙台 五橋 愛宕橋 河原町 長町一丁目 長町 長町南 富沢'),
    cars: 4
}, {
    id: 'SendaiSubway.Tozai',
    title: {ja: '地下鉄東西線', en: 'Tozai Line'},
    color: '#1E96D4',
    altitude: -1,
    ground: [],
    stations: words('八木山動物公園 青葉山 川内 国際センター 大町西公園 青葉通一番町 仙台 宮城野通 連坊 薬師堂 卸町 六丁の目 荒井'),
    cars: 4
}, {
    id: 'JR-East.Tohoku',
    title: {ja: '東北本線', en: 'Tohoku Line'},
    color: '#F08C00',
    stations: words('白石 東白石 北白川 大河原 船岡 槻木 岩沼 館腰 名取 南仙台 太子堂 長町 仙台 東仙台 岩切 陸前山王 国府多賀城 塩釜 松島 愛宕 品井沼 鹿島台 松山町 小牛田'),
    cars: 4
}, {
    id: 'JR-East.Rifu',
    title: {ja: '東北本線（利府支線）', en: 'Tohoku Line (Rifu Branch)'},
    color: '#F08C00',
    stations: words('岩切 新利府 利府'),
    cars: 4
}, {
    id: 'JR-East.Joban',
    title: {ja: '常磐線', en: 'Joban Line'},
    color: '#7B5CD6',
    stations: words('原ノ町 鹿島 日立木 相馬 駒ケ嶺 新地 坂元 山下 浜吉田 亘理 逢隈 岩沼'),
    cars: 4
}, {
    id: 'SAT.Airport',
    title: {ja: '仙台空港鉄道 空港アクセス線', en: 'Sendai Airport Transit (Airport Line)'},
    color: '#E5486D',
    stations: words('名取 杜せきのした 美田園 仙台空港'),
    cars: 2
}, {
    id: 'JR-East.Senzan',
    title: {ja: '仙山線', en: 'Senzan Line'},
    color: '#B5A300',
    stations: words('仙台 東照宮 北仙台 北山 東北福祉大前 国見 葛岡 陸前落合 愛子 陸前白沢 熊ケ根 作並 奥新川 面白山高原 山寺 高瀬 楯山 羽前千歳 北山形 山形'),
    cars: 4
}, {
    id: 'JR-East.Senseki',
    title: {ja: '仙石線', en: 'Senseki Line'},
    color: '#3F6BE0',
    // The section from Aoba-dori to Rikuzen-Haranomachi is underground
    altitude: -1,
    ground: words('苦竹 小鶴新田 福田町 陸前高砂 中野栄 多賀城 下馬 西塩釜 本塩釜 東塩釜 陸前浜田 松島海岸 高城町 手樽 陸前富山 陸前大塚 東名 野蒜 陸前小野 鹿妻 矢本 東矢本 陸前赤井 石巻あゆみ野 蛇田 陸前山下 石巻'),
    stations: words('あおば通 仙台 榴ケ岡 宮城野原 陸前原ノ町 苦竹 小鶴新田 福田町 陸前高砂 中野栄 多賀城 下馬 西塩釜 本塩釜 東塩釜 陸前浜田 松島海岸 高城町 手樽 陸前富山 陸前大塚 東名 野蒜 陸前小野 鹿妻 矢本 東矢本 陸前赤井 石巻あゆみ野 蛇田 陸前山下 石巻'),
    cars: 4
}, {
    id: 'JR-East.SensekiTohoku',
    title: {ja: '仙石東北ライン', en: 'Senseki-Tohoku Line'},
    color: '#E8562A',
    stations: words('塩釜 高城町'),
    cars: 4
}];

const railwayLookup = Object.fromEntries(railways.map(railway => [railway.id, railway]));

const slug = name => stationTable[name].en.normalize('NFD').replace(/[^A-Za-z]/g, '');
const stationId = (railway, name) => `${railway.id}.${slug(name)}`;
const isGround = ({altitude, ground}, name) => !altitude || ground.includes(name);

// --- Coordinates ---------------------------------------------------------

// 1 degree in kilometers around Sendai
const KX = 87.42;
const KY = 110.98;
const distance = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);

// Without surveyed track data, connect the stations with a smooth (Catmull-Rom)
// curve. The result only approximates the real alignment.
function getSegment(railway, index) {
    const track = (tracks[railway.id] || [])[index];

    if (track) {
        return track;
    }

    const at = i => {
            const station = stationTable[railway.stations[i]];
            return station && station.coord;
        },
        b = at(index),
        c = at(index + 1),
        a = at(index - 1) || b,
        d = at(index + 2) || c,
        length = distance(b, c),
        tangent = (p, q) => {
            const x = (q[0] - p[0]) * KX,
                y = (q[1] - p[1]) * KY,
                l = Math.hypot(x, y) || 1;
            return [x / l * length * .9 / KX, y / l * length * .9 / KY];
        },
        m1 = tangent(a, c),
        m2 = tangent(b, d),
        count = Math.max(8, Math.round(length / .1)),
        coords = [];

    for (let i = 0; i <= count; i++) {
        const t = i / count,
            t2 = t * t,
            t3 = t2 * t,
            h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];

        coords.push([0, 1].map(k => +(h[0] * b[k] + h[1] * m1[k] + h[2] * c[k] + h[3] * m2[k]).toFixed(7)));
    }
    return coords;
}

function getSublines(railway) {
    const sublines = [],
        {stations, altitude = 0} = railway;

    for (let i = 0; i < stations.length - 1; i++) {
        const coords = getSegment(railway, i),
            level = isGround(railway, stations[i]) && isGround(railway, stations[i + 1]) ? 0 : altitude,
            last = sublines[sublines.length - 1];

        if (last && last.altitude === level) {
            last.coords.push(...coords.slice(1));
        } else {
            sublines.push({type: 'main', coords, altitude: level});
        }
    }
    // Slope between the underground and the ground sections
    sublines.forEach((subline, i) => {
        if (subline.altitude < 0) {
            if (sublines[i - 1]) {
                subline.start = {altitude: 0};
            }
            if (sublines[i + 1]) {
                subline.end = {altitude: 0};
            }
        }
    });
    return sublines;
}

// --- Timetables ----------------------------------------------------------

const timetables = Object.fromEntries(railways.map(({id}) => [id, []]));
const pad = value => `0${value}`.slice(-2);
const formatTime = minutes => {
    const total = Math.round(minutes);
    return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
};
const parseTime = string => {
    const [hours, minutes] = string.split(':').map(Number);
    return hours * 60 + minutes;
};
let serial = 0;

// Adds a train that runs through one or more railways. Each leg is
// {railway, names, offsets (minutes from the first station), stops}
function addTrain(legs, start, type, calendar) {
    const number = `${type.prefix}${++serial}`,
        lastLeg = legs[legs.length - 1],
        lastName = lastLeg.names[lastLeg.names.length - 1],
        ids = legs.map(({railway}) => `${railway.id}.${number}.${calendar}`);

    legs.forEach(({railway, names, offsets, stops}, index) => {
        const ascending = railway.stations.indexOf(names[0]) < railway.stations.indexOf(names[1]),
            entries = names.map((name, i) => ({name, time: start + offsets[i]}))
                .filter(({name}, i) => !stops || i === 0 || i === names.length - 1 || stops.has(name)),
            timetable = {
                id: ids[index],
                t: ids[index].replace(/\.\w+$/, ''),
                r: railway.id,
                y: type.id,
                d: `${railway.id}.${ascending ? 'Ascending' : 'Descending'}`,
                os: [stationId(legs[0].railway, legs[0].names[0])],
                ds: [stationId(lastLeg.railway, lastName)],
                tt: entries.map(({name, time}, i) => {
                    const last = i === entries.length - 1;
                    return Object.assign(
                        {s: stationId(railway, name)},
                        last ? {a: formatTime(time)} : {d: formatTime(time)}
                    );
                })
            };

        if (index > 0) {
            timetable.pt = [ids[index - 1]];
        }
        if (index < legs.length - 1) {
            timetable.nt = [ids[index + 1]];
        }
        timetables[railway.id].push(timetable);
    });
}

const REAL = {id: 'SendaiSubway.Local', prefix: ''};
const ESTIMATED = {id: 'JR-East.LocalEstimated', prefix: 'E'};
const ESTIMATED_RAPID = {id: 'JR-East.RapidEstimated', prefix: 'R'};

const subwayOffsets = {
    ns: [0, 2, 4, 5, 7, 9, 10, 12, 14, 15, 17, 19, 20, 22, 23, 25, 28],
    nn: [0, 2, 4, 5, 7, 9, 10, 12, 14, 15, 17, 19, 21, 23, 24, 26, 28],
    te: [0, 3, 5, 7, 9, 10, 12, 14, 17, 19, 21, 23, 26],
    tw: [0, 2, 5, 7, 9, 12, 14, 16, 17, 19, 20, 23, 26]
};

for (const [calendar, table] of [['Weekday', subwayTimes.weekday], ['SaturdayHoliday', subwayTimes.holiday]]) {
    for (const [key, string] of Object.entries(table)) {
        const railway = railwayLookup[key[0] === 'n' ? 'SendaiSubway.Namboku' : 'SendaiSubway.Tozai'],
            reverse = key === 'nn' || key === 'tw',
            names = reverse ? railway.stations.slice().reverse() : railway.stations,
            offsets = subwayOffsets[key],
            total = offsets[offsets.length - 1];

        for (const range of words(string)) {
            const [start, end] = range.split('-').map(parseTime);
            addTrain([{railway, names, offsets: offsets.map(v => v * (end - start) / total)}], start, REAL, calendar);
        }
    }
}

const leg = (id, from, to, stops) => {
    const railway = railwayLookup[id],
        i = railway.stations.indexOf(from),
        j = railway.stations.indexOf(to);

    if (i < 0 || j < 0) {
        throw new Error(`Unknown section: ${id} ${from} ${to}`);
    }
    return {
        railway,
        names: i < j ? railway.stations.slice(i, j + 1) : railway.stations.slice(j, i + 1).reverse(),
        stops
    };
};

// Splits the running time by the distance, adding time for each stop
function setOffsets(legs, minutes) {
    let position = 0;
    const result = legs.map(item => {
            const {railway, names, stops} = item,
                offsets = names.map((name, i) => {
                    if (i > 0) {
                        const a = railway.stations.indexOf(names[i - 1]),
                            b = railway.stations.indexOf(name),
                            coords = getSegment(railway, Math.min(a, b));

                        for (let k = 1; k < coords.length; k++) {
                            position += distance(coords[k - 1], coords[k]);
                        }
                        position += !stops || stops.has(name) ? .9 : 0;
                    }
                    return position;
                });
            return Object.assign({}, item, {offsets});
        }),
        scale = minutes / position;

    return result.map(item => Object.assign(item, {offsets: item.offsets.map(v => v * scale)}));
}

function reverseLegs(legs) {
    return legs.slice().reverse().map(item => Object.assign({}, item, {names: item.names.slice().reverse()}));
}

// Adds the estimated trains that share the platforms of Sendai (or the first
// station). Every service is {legs, minutes, counts}, where counts holds the
// number of trains in each hour from 5 to 24 at the first station; inbound
// trains are counted there too, so they start earlier by their running time.
function addCorridor(services, inbound) {
    for (let hour = 0; hour < 20; hour++) {
        const queue = [];

        for (let k = 0, added = true; added; k++) {
            added = false;
            for (const service of services) {
                if (k < service.counts[hour]) {
                    queue.push(service);
                    added = true;
                }
            }
        }
        queue.forEach(({legs, minutes, type = ESTIMATED}, i) => {
            const time = hour === 19 ? 1442 + i * 8 : (hour + 5) * 60 + (i + .5) / queue.length * 60;

            for (const calendar of ['Weekday', 'SaturdayHoliday']) {
                addTrain(
                    setOffsets(inbound ? reverseLegs(legs) : legs, minutes),
                    inbound ? time - minutes : time, type, calendar
                );
            }
        });
    }
}

const subtract = (a, b) => a.map((v, i) => v - b[i]);
const limit = (a, max) => a.map(v => Math.min(v, max));

// South: Tohoku Line, Joban Line and Sendai Airport Line
{
    const airport = [leg('JR-East.Tohoku', '仙台', '名取'), leg('SAT.Airport', '名取', '仙台空港')],
        shiroishi = [leg('JR-East.Tohoku', '仙台', '白石')],
        iwanuma = [leg('JR-East.Tohoku', '仙台', '岩沼')],
        haranomachi = [...iwanuma, leg('JR-East.Joban', '岩沼', '原ノ町')],
        yamashita = [...iwanuma, leg('JR-East.Joban', '岩沼', '山下')],
        add = (airportCounts, tohoku, joban, inbound) => addCorridor([
            {legs: airport, minutes: 25, counts: airportCounts},
            {legs: shiroishi, minutes: 48, counts: limit(tohoku, 4)},
            {legs: haranomachi, minutes: 82, counts: limit(joban, 1)},
            {legs: iwanuma, minutes: 21, counts: subtract(tohoku, limit(tohoku, 4))},
            {legs: yamashita, minutes: 46, counts: subtract(joban, limit(joban, 1))}
        ], inbound);

    add(
        numbers('1 2 2 3 3 3 3 3 3 3 3 3 2 2 2 2 2 1 1 0'),
        numbers('0 3 7 4 2 2 2 2 2 2 3 1 4 4 4 2 2 3 2 1'),
        numbers('1 1 1 2 1 1 1 1 1 1 1 2 2 2 2 2 2 1 1 0')
    );
    add(
        numbers('1 1 3 2 3 3 3 3 3 3 3 2 3 2 2 2 2 2 1 0'),
        numbers('2 3 6 5 5 3 2 2 2 2 2 2 3 4 3 3 1 2 1 0'),
        numbers('0 3 2 2 1 1 1 1 1 1 1 1 1 3 2 1 2 1 2 0'),
        true
    );
}

// North and west. The inbound counts are assumed to equal the outbound ones.
{
    const north = numbers('0 4 4 4 3 2 2 1 1 2 3 4 5 5 4 3 3 3 2 1'),
        rifu = numbers('0 1 2 2 1 1 0 0 0 0 0 1 2 2 2 1 1 1 1 0'),
        shuttle = numbers('0 0 0 0 0 0 1 1 1 1 1 1 0 0 0 0 0 0 0 0'),
        yamagata = numbers('0 1 1 1 1 1 2 1 1 1 1 1 1 1 1 1 1 1 0 0'),
        ayashi = numbers('0 3 3 4 3 2 3 3 3 3 3 4 3 2 3 3 3 2 1 1'),
        aobadori = numbers('1 4 6 7 7 5 6 5 5 4 4 5 7 6 6 5 4 3 2 1'),
        tagajo = numbers('1 4 5 5 5 3 3 3 3 3 4 5 7 6 6 5 4 3 2 1'),
        ishinomaki = numbers('1 1 1 1 1 0 1 1 0 1 1 1 1 1 1 1 1 1 0 0'),
        rest = subtract(aobadori, tagajo),
        takagimachi = limit(subtract(tagajo, ishinomaki), 1),
        daytime = (counts, inside) => counts.map((v, hour) => ((hour >= 4 && hour <= 10) === inside ? v : 0)),
        senseki = to => [leg('JR-East.Senseki', 'あおば通', to)],
        rapidStops = new Set(words('仙台 塩釜 高城町 野蒜 陸前小野 矢本 陸前赤井 石巻あゆみ野 蛇田 陸前山下 石巻'));

    for (const inbound of [false, true]) {
        addCorridor([
            {legs: [leg('JR-East.Tohoku', '仙台', '小牛田')], minutes: 45, counts: subtract(north, rifu)},
            {legs: [leg('JR-East.Tohoku', '仙台', '岩切'), leg('JR-East.Rifu', '岩切', '利府')], minutes: 17, counts: rifu},
            {
                legs: [
                    leg('JR-East.Tohoku', '仙台', '塩釜', rapidStops),
                    leg('JR-East.SensekiTohoku', '塩釜', '高城町', rapidStops),
                    leg('JR-East.Senseki', '高城町', '石巻', rapidStops)
                ],
                minutes: 60,
                type: ESTIMATED_RAPID,
                counts: numbers('0 1 1 1 1 1 0 1 1 1 1 1 1 1 1 1 0 0 0 0')
            }
        ], inbound);
        addCorridor([
            {legs: [leg('JR-East.Senzan', '仙台', '山形')], minutes: 80, counts: yamagata},
            {legs: [leg('JR-East.Senzan', '仙台', '愛子')], minutes: 27, counts: subtract(ayashi, yamagata)}
        ], inbound);
        addCorridor([
            {legs: senseki('石巻'), minutes: 88, counts: ishinomaki},
            {legs: senseki('高城町'), minutes: 45, counts: takagimachi},
            {legs: senseki('東塩釜'), minutes: 33, counts: subtract(subtract(tagajo, ishinomaki), takagimachi)},
            {legs: senseki('多賀城'), minutes: 22, counts: daytime(rest, true)},
            {legs: senseki('小鶴新田'), minutes: 14, counts: daytime(rest, false)}
        ], inbound);
        addCorridor([{legs: [leg('JR-East.Rifu', '岩切', '利府')], minutes: 6, counts: shuttle}], inbound);
    }
}

// --- Output --------------------------------------------------------------

const write = (path, data) => fs.writeFileSync(`data/${path}`, `${JSON.stringify(data, null, 1)}\n`);
const bound = name => ({ja: `${name}方面`, en: `For ${stationTable[name].en}`});

for (const file of fs.readdirSync('data')) {
    if (file.endsWith('.json')) {
        fs.rmSync(`data/${file}`);
    }
}
fs.rmSync('data/train-timetables', {recursive: true, force: true});
fs.mkdirSync('data/train-timetables');

write('railways.json', railways.map(railway => {
    const {id, title, color, altitude, stations, cars} = railway,
        stops = stations.map(name => stationId(railway, name)),
        types = new Set(timetables[id].map(({y}) => y));

    return Object.assign({
        id,
        title,
        stations: stops,
        trainTypes: [...types].map(type => ({id: type, stops})),
        ascending: `${id}.Ascending`,
        descending: `${id}.Descending`,
        color,
        carComposition: cars
    }, altitude ? {altitude} : {});
}));

write('stations.json', [].concat(...railways.map(railway => railway.stations.map(name => Object.assign({
    id: stationId(railway, name),
    railway: railway.id,
    coord: stationTable[name].coord,
    title: {ja: name, en: stationTable[name].en}
}, isGround(railway, name) ? {} : {altitude: railway.altitude})))));

const groups = new Map();
for (const railway of railways) {
    for (const name of railway.stations) {
        groups.set(name, [...(groups.get(name) || []), {id: stationId(railway, name), ground: isGround(railway, name)}]);
    }
}
// Stations at the same level share a footprint; both levels form one group
write('station-groups.json', [...groups.values()].filter(items => items.length > 1).map(items =>
    [true, false].map(level => items.filter(({ground}) => ground === level).map(({id}) => id)).filter(ids => ids.length)
));

write('coordinates.json', {
    airways: [],
    railways: railways.map(railway => Object.assign(
        {id: railway.id, sublines: getSublines(railway), color: railway.color},
        railway.altitude ? {altitude: railway.altitude} : {}
    ))
});

write('rail-directions.json', [].concat(...railways.map(({id, stations}) => [
    {id: `${id}.Ascending`, title: bound(stations[stations.length - 1])},
    {id: `${id}.Descending`, title: bound(stations[0])}
])));

write('train-types.json', [
    {id: REAL.id, title: {ja: '普通', en: 'Local'}},
    {id: ESTIMATED.id, title: {ja: '普通（時刻は推定）', en: 'Local (estimated time)'}},
    {id: ESTIMATED_RAPID.id, title: {ja: '快速（時刻は推定）', en: 'Rapid (estimated time)'}}
]);

write('operators.json', [
    {id: 'SendaiSubway', title: {ja: '仙台市交通局', en: 'Sendai City Transportation Bureau'}},
    {id: 'JR-East', title: {ja: 'JR東日本', en: 'JR East'}},
    {id: 'SAT', title: {ja: '仙台空港鉄道', en: 'Sendai Airport Transit'}}
].map(operator => Object.assign(operator, {color: '#FFFFFF', tailcolor: '#FFFFFF'})));

for (const file of ['train-vehicles', 'airports', 'flight-statuses', 'poi']) {
    write(`${file}.json`, []);
}

for (const [id, items] of Object.entries(timetables)) {
    fs.writeFileSync(`data/train-timetables/${id.toLowerCase().replace('.', '-')}.json`,
        `[\n${items.map(item => JSON.stringify(item)).join(',\n')}\n]\n`);
    console.log(id, items.length);
}
