// The seven continents (D68) and which country or territory belongs to which (D77).
// Source: the UN's M49 list, with the Americas split into North (including Central America and
// the Caribbean) and South. So Russia is in Europe; Turkey, Cyprus and the Caucasus are in Asia.
// `un` = the 193 member states (D16); `other` = territories, including Overture's X? codes for
// disputed areas (D8). One country has one continent; its territories may have another
// (Greenland is in North America). Checked by tests/stats.test.js.
import type { CountryIso } from './types.ts';

export type ContinentSlug = 'africa' | 'antarctica' | 'asia' | 'europe' | 'north-america' | 'oceania' | 'south-america';
export interface Continent { slug: ContinentSlug; name: string; un: readonly CountryIso[]; other: readonly CountryIso[] }

const codes = (list: string): CountryIso[] => list.split(' ').filter(Boolean);

export const CONTINENTS: readonly Continent[] = [
  { slug: 'africa', name: 'Africa',
    un: codes('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'),
    other: codes('EH IO RE SH TF XT XY YT') },
  { slug: 'antarctica', name: 'Antarctica', un: [], other: codes('AQ') },
  { slug: 'asia', name: 'Asia',
    un: codes('AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PH QA KR SA SG LK SY TJ TH TL TR TM AE UZ VN YE'),
    other: codes('HK MO PS TW XA XB XC XD XG XH XI XL XM XN XO XP XQ XR XU XW XX XZ') },
  { slug: 'europe', name: 'Europe',
    un: codes('AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB'),
    other: codes('AX FO GG GI IM JE SJ VA XJ XK') },
  { slug: 'north-america', name: 'North America',
    un: codes('AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US'),
    other: codes('AI AW BL BM BQ CP CW GL GP KY MF MQ MS PM PR SX TC VG VI XE XS') },
  { slug: 'oceania', name: 'Oceania',
    un: codes('AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU'),
    other: codes('AS CC CK CX GU HM MP NC NF NU PF PN TK UM WF') },
  { slug: 'south-america', name: 'South America',
    un: codes('AR BO BR CL CO EC GY PY PE SR UY VE'),
    other: codes('BV FK GF GS') },
];

const BY_COUNTRY = new Map<CountryIso, Continent>(CONTINENTS.flatMap((c) => [...c.un, ...c.other].map((cc) => [cc, c] as const)));
const BY_SLUG = new Map<string, Continent>(CONTINENTS.map((c) => [c.slug, c]));

/** The continent of a country or territory; null for a code we don't know (a new disputed area in a data update). */
export const continentOf = (cc: CountryIso): Continent | null => BY_COUNTRY.get(cc) ?? null;
export const continentBySlug = (slug: string): Continent | null => BY_SLUG.get(slug) ?? null;

/** The order pages show them in: where most of our travellers have been comes first. */
export const CONTINENT_ORDER: readonly ContinentSlug[] = ['europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania', 'antarctica'];
