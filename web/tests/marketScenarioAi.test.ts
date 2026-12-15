import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMarketScenarioSummary,
} from '../server/aiAnalysis';
import type {
  MarketScenarioSummaryRequest,
} from '../src/types/market';

function makeInput(availableAxes: number): MarketScenarioSummaryRequest {
  return {
    regime: {
      macro_regime_label: 'نامشخص',
      systematic_risk: 'نامشخص',
      analysis_reliability: 'محدود',
      axes_summary: availableAxes > 0
        ? [{
            axis_id: 'technical',
            title: 'تکنیکال',
            data_status: 'AVAILABLE',
            regime_label: 'متعادل',
            risk_score: 0,
            summary: 'داده آزمایشی',
          }]
        : [],
      available_axes_count: availableAxes,
      partial_axes_count: 0,
      insufficient_axes_count: 6 - availableAxes,
      resilient_sectors: [],
      vulnerable_sectors: [],
      daily_watch_variables: [],
      existing_scenarios: [],
    },
  };
}

test('بدون محور قابل استفاده، پاسخ نامشخص بدون فراخوانی AI برمی‌گردد', async () => {
  let providerCalled = false;

  const result = await generateMarketScenarioSummary(
    makeInput(0),
    async () => {
      providerCalled = true;
      throw new Error('AI نباید فراخوانی شود');
    },
  );

  assert.equal(providerCalled, false);
  assert.equal(result.overall_stance, 'نامشخص');
  assert.equal(result.confidence_level, 'کم');
  assert.deepEqual(result.sources_used, []);
  assert.match(result.model, /بدون فراخوانی/);
  assert.ok(result.generated_at);
});

test('با کمتر از سه محور، اطمینان بالا به متوسط محدود می‌شود', async () => {
  let providerCalled = false;

  const result = await generateMarketScenarioSummary(
    makeInput(1),
    async () => {
      providerCalled = true;
      return {
        provider: 'Gemini',
        model: 'test-model',
        data: {
          overall_stance: 'متعادل / انتخابی',
          horizon: 'کوتاه‌مدت',
          confidence_level: 'بالا',
          executive_summary: 'جمع‌بندی آزمایشی',
          scenarios: {
            base_case: 'سناریوی پایه',
            bullish_case: 'سناریوی صعودی',
            bearish_case: 'سناریوی نزولی',
          },
          sector_rotation_takeaway: 'داده کافی نیست',
          key_triggers: ['محرک آزمایشی'],
          risk_note: 'ریسک آزمایشی',
        },
      };
    },
  );

  assert.equal(providerCalled, true);
  assert.equal(result.overall_stance, 'متعادل / انتخابی');
  assert.equal(result.confidence_level, 'متوسط');
  assert.equal(result.horizon, 'کوتاه‌مدت');
  assert.deepEqual(result.key_triggers, ['محرک آزمایشی']);
  assert.ok(result.sources_used.includes('محورهای رژیم بازار'));
  assert.equal(result.model, 'Gemini / test-model');
});
