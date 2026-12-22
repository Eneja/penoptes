import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  focusStoriesOnNigeria,
  isNigeriaSocialStory,
  isNigeriaStory,
} from '../scripts/lib/nigeria-focus.mjs';
import {
  focusForecastsOnNigeria,
  includeNigeriaForecasts,
  isNigeriaForecast,
} from '../scripts/seed-forecasts.mjs';

describe('Nigeria focus for AI insights', () => {
  it('recognizes Nigerian sources, Nigerian places and Nigerian social media', () => {
    assert.equal(isNigeriaStory({ primaryTitle: 'Fuel prices rise', primarySource: 'Punch Newspapers' }), true);
    assert.equal(isNigeriaStory({ primaryTitle: 'Lagos port congestion worsens', primarySource: 'Reuters' }), true);
    assert.equal(isNigeriaStory({ primaryTitle: 'Talks resume in Geneva', primarySource: 'Reuters' }), false);
    assert.equal(isNigeriaSocialStory({ primarySource: 'Bluesky Nigeria', sources: ['Bluesky Nigeria'] }), true);
    assert.equal(isNigeriaSocialStory({ primarySource: 'Bluesky Nigeria', sources: ['Bluesky Nigeria', 'Punch Newspapers'] }), false);
  });

  it('puts Nigerian stories first and keeps a Nigerian social media story', () => {
    const ranked = [
      { primaryTitle: 'Global markets fall', primarySource: 'Reuters' },
      { primaryTitle: 'Summit opens in Brussels', primarySource: 'BBC' },
      { primaryTitle: 'Nigeria raises interest rates', primarySource: 'Reuters' },
    ];
    const pool = [
      ...ranked,
      { primaryTitle: 'Abuja announces new security plan', primarySource: 'Vanguard Nigeria' },
      { primaryTitle: 'Bluesky @reporter: Power cuts across Lagos today', primarySource: 'Bluesky Nigeria', sources: ['Bluesky Nigeria'] },
      { primaryTitle: 'Kano traders protest levy', primarySource: 'Daily Trust' },
    ];
    const result = focusStoriesOnNigeria(ranked, pool, 4, 0.75);
    assert.equal(result.length, 4);
    assert.equal(result.slice(0, 3).every(isNigeriaStory), true);
    assert.equal(result.some(isNigeriaSocialStory), true);
    assert.equal(new Set(result.map((story) => story.primaryTitle)).size, result.length);
  });
});

describe('Nigeria focus for forecasts', () => {
  const nigeria = { id: 'ng', region: 'Nigeria', title: 'Naira pressure continues', probability: 0.6 };
  const other = (id) => ({ id, region: 'Europe', title: `European outlook ${id}`, probability: 0.6 });

  it('identifies forecasts about Nigeria', () => {
    assert.equal(isNigeriaForecast(nigeria), true);
    assert.equal(isNigeriaForecast({ id: 'x', region: 'West Africa', title: 'Lagos shipping delays' }), true);
    assert.equal(isNigeriaForecast(other('eu')), false);
  });

  it('lists Nigerian forecasts first without changing the others', () => {
    const list = [other('a'), nigeria, other('b')];
    assert.deepEqual(focusForecastsOnNigeria(list).map((p) => p.id), ['ng', 'a', 'b']);
  });

  it('adds a publishable Nigerian forecast that selection left out and keeps the pool size', () => {
    const pool = [other('a'), other('b'), other('c')];
    const result = includeNigeriaForecasts(pool, [nigeria]);
    assert.equal(result.length, 3);
    assert.equal(result[0].id, 'ng');
    assert.deepEqual(result.map((p) => p.id).sort(), ['a', 'b', 'ng']);
  });

  it('does not add a Nigerian forecast below the publication floor', () => {
    const pool = [other('a'), other('b')];
    const weak = { ...nigeria, id: 'weak', probability: 0 };
    assert.deepEqual(includeNigeriaForecasts(pool, [weak]).map((p) => p.id), ['a', 'b']);
  });
});
