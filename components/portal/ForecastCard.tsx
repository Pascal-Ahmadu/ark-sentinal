import { LineAreaChart } from '@/components/charts/LineAreaChart';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { Forecast } from '@/lib/domain/forecast';
import type { DailyPoint } from '@/lib/domain/ledger';
import { formatDate, formatShortDay } from '@/lib/utils/format';
import { formatNaira, koboToMillions } from '@/lib/utils/money';

/**
 * Cash flow forecast: the actual closing balance, then the projection with a
 * pessimistic and an optimistic band, against the liquidity floor. The method
 * is stated on the card so the number is never mistaken for a prediction.
 */
export function ForecastCard({ series, forecast, floorKobo }: { series: DailyPoint[]; forecast: Forecast; floorKobo: number }) {
  const history = series.slice(-14);
  const millions = (k: number) => Number(koboToMillions(Math.max(0, k)).toFixed(2));
  const labels = [...history.map((p) => formatShortDay(p.date)), ...forecast.points.map((p) => formatShortDay(p.date))].map((l, i, all) => (i % Math.max(1, Math.ceil(all.length / 12)) === 0 || i === all.length - 1 ? l : ''));
  const actual = history.map((p) => p.closingBalanceKobo);
  const last = forecast.points.at(-1);
  return (
    <Card>
      <CardHeader
        title="Cash flow forecast"
        description={forecast.points.length ? `Projects the last ${forecast.lookbackDays} days’ average net of ${formatNaira(forecast.dailyNetKobo)} per day forward ${forecast.points.length} days, with a one-standard-deviation band. A projection, not a prediction.` : 'Needs posted activity to project from.'}
        action={
          forecast.floorBreachDate ? (
            <Badge tone="error">Projected below floor on {formatDate(forecast.floorBreachDate)}</Badge>
          ) : forecast.floorBreachDatePessimistic ? (
            <Badge tone="warning">Pessimistic case breaches floor on {formatDate(forecast.floorBreachDatePessimistic)}</Badge>
          ) : forecast.points.length ? (
            <Badge tone="success">Above floor through {formatDate(forecast.points.at(-1)!.date)}</Badge>
          ) : undefined
        }
      />
      <CardBody>
        {forecast.points.length ? (
          <>
            <LineAreaChart
              title="Balance forecast"
              labels={labels}
              formatValue={(v) => `₦${v.toFixed(1)}m`}
              series={[
                { label: 'Actual then projected balance', values: [...actual, ...forecast.points.map((p) => p.projectedKobo)].map(millions) },
                { label: 'Optimistic', values: [...actual, ...forecast.points.map((p) => p.highKobo)].map(millions) },
                { label: 'Pessimistic', values: [...actual, ...forecast.points.map((p) => p.lowKobo)].map(millions) },
              ]}
            />
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-[#7C7C7C]">Liquidity floor</dt>
                <dd className="font-medium tabular-nums text-[#292929]">{formatNaira(floorKobo)}</dd>
              </div>
              <div>
                <dt className="text-[#7C7C7C]">Average daily net</dt>
                <dd className={`font-medium tabular-nums ${forecast.dailyNetKobo < 0 ? 'text-[#FF5E5E]' : 'text-[#292929]'}`}>{formatNaira(forecast.dailyNetKobo)}</dd>
              </div>
              <div>
                <dt className="text-[#7C7C7C]">Projected on {last ? formatDate(last.date) : ''}</dt>
                <dd className="font-medium tabular-nums text-[#292929]">{last ? formatNaira(last.projectedKobo) : '—'}</dd>
              </div>
              <div>
                <dt className="text-[#7C7C7C]">Pessimistic case</dt>
                <dd className="font-medium tabular-nums text-[#292929]">{last ? formatNaira(last.lowKobo) : '—'}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-[#7C7C7C]">Import notifications to build a forecast.</p>
        )}
      </CardBody>
    </Card>
  );
}
