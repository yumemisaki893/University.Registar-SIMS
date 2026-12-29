"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function EnrollmentBarChart({ data }: { data: { label: string; enrolled: number }[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Enrollment by academic year chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="label" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Bar dataKey="enrolled" fill="currentColor" className="text-primary" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PassRateLineChart({ data }: { data: { label: string; passRate: number }[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Pass rate trend chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="label" />
          <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
          <Tooltip formatter={(v) => [`${Math.round(Number(v) * 100)}%`, "Pass rate"]} />
          <Line type="monotone" dataKey="passRate" stroke="currentColor" className="text-primary" strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
