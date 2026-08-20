'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ReactNode } from 'react';

type TrendDatum = {
  date: string;
  reviewCount: number;
  averageRating: number | null;
  averageSentiment: number | null;
};

const shortDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
    new Date(value),
  );
const tooltipDate = (value: ReactNode) =>
  typeof value === 'string' ? shortDate(value) : value;

export function RatingVolumeChart({ data }: { data: TrendDatum[] }) {
  return (
    <ChartFrame label="Rating and review volume trend">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            axisLine={false}
            tickLine={false}
          />
          <YAxis yAxisId="rating" domain={[1, 5]} axisLine={false} tickLine={false} />
          <YAxis yAxisId="volume" orientation="right" axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={tooltipDate} />
          <Line
            yAxisId="rating"
            dataKey="averageRating"
            name="Average rating"
            stroke="var(--brand)"
            strokeWidth={2.5}
            connectNulls
            dot={false}
          />
          <Line
            yAxisId="volume"
            dataKey="reviewCount"
            name="Review volume"
            stroke="#a8a2ec"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <ChartTable
        caption="Rating and review volume trend data"
        columns={['Date', 'Average rating', 'Review volume']}
        rows={data.map((item) => [
          shortDate(item.date),
          item.averageRating?.toFixed(1) ?? '—',
          String(item.reviewCount),
        ])}
      />
    </ChartFrame>
  );
}

export function SentimentTrendChart({ data }: { data: TrendDatum[] }) {
  return (
    <ChartFrame label="Daily sentiment trend">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            axisLine={false}
            tickLine={false}
          />
          <YAxis domain={[-100, 100]} axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={tooltipDate} />
          <Bar
            dataKey="averageSentiment"
            name="Average sentiment"
            fill="var(--success)"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
      <ChartTable
        caption="Daily sentiment trend data"
        columns={['Date', 'Average sentiment']}
        rows={data.map((item) => [
          shortDate(item.date),
          item.averageSentiment?.toFixed(0) ?? '—',
        ])}
      />
    </ChartFrame>
  );
}

function ChartFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <section className="h-64" aria-label={label}>
      {children}
    </section>
  );
}

function ChartTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <details className="mt-3 h-auto text-xs text-muted">
      <summary className="cursor-pointer font-semibold text-brand">
        View chart data
      </summary>
      <table className="mt-2 w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} className="py-1 pr-3">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="py-1 pr-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
