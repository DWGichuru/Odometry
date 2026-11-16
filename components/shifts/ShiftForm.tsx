"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Platform } from "@/types/shift";
import { emptyLine, isValid, validateShiftEntry } from "@/lib/shift-entry";
import type { EarningLineInput, ShiftEntryErrors, ShiftFormData } from "@/lib/shift-entry";
import { createShift, updateShift } from "@/actions/shifts";
import { currencySymbol } from "@/lib/currency";
import { kmToMiles } from "@/lib/units";
import EarningLinesEditor from "./EarningLinesEditor";
import { errorClasses, inputClasses, labelClasses } from "./form-classes";

type OdoMode = "odometer" | "distance";

interface ShiftFormProps {
  shift?: {
    id: string;
    date: string;
    earnings: { platform: string; amountEarned: number; tripsCompleted: number }[];
    startTime: string;
    endTime: string;
    startOdometer: number;
    endOdometer: number;
  };
  currency: string;
  distanceUnit: "KM" | "MI";
}

function todayLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

function toDisplayUnit(km: number, unit: "KM" | "MI"): string {
  const value = unit === "MI" ? kmToMiles(km) : km;
  return String(Math.round(value * 100) / 100);
}

export default function ShiftForm({ shift, currency, distanceUnit }: ShiftFormProps) {
  const router = useRouter();
  const editing = Boolean(shift);
  const distanceLabel = distanceUnit === "MI" ? "mi" : "km";
  const moneySymbol = currencySymbol(currency);

  const [date, setDate] = useState(shift?.date ?? todayLocal());
  const [lines, setLines] = useState<EarningLineInput[]>(
    shift
      ? shift.earnings.map((e) => ({
          platform: e.platform as Platform,
          amountEarned: String(e.amountEarned),
          tripsCompleted: String(e.tripsCompleted),
        }))
      : [emptyLine(Platform.UBER)],
  );
  const [startTime, setStartTime] = useState(
    shift
      ? new Date(shift.startTime).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        })
      : "",
  );
  const [endTime, setEndTime] = useState(
    shift
      ? new Date(shift.endTime).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        })
      : "",
  );
  const [odoMode, setOdoMode] = useState<OdoMode>("odometer");
  const [startOdometer, setStartOdometer] = useState(
    shift ? toDisplayUnit(shift.startOdometer, distanceUnit) : "",
  );
  const [distance, setDistance] = useState("");
  const [endOdometer, setEndOdometer] = useState(
    shift ? toDisplayUnit(shift.endOdometer, distanceUnit) : "",
  );

  const [errors, setErrors] = useState<ShiftEntryErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function formData(): ShiftFormData {
    return {
      date,
      lines,
      startTime,
      endTime,
      odoMode,
      startOdometer,
      distance,
      endOdometer,
    };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setServerError(null);
    setSaved(false);

    const data = formData();
    const entryErrors = validateShiftEntry(data);
    if (!isValid(entryErrors)) {
      setErrors(entryErrors);
      return;
    }

    setSaving(true);

    const fd = new FormData();
    fd.set("date", date);
    for (const line of lines) {
      fd.append("platform", line.platform);
      fd.append("amountEarned", line.amountEarned);
      fd.append("tripsCompleted", line.tripsCompleted);
    }
    fd.set("startTime", startTime);
    fd.set("endTime", endTime);
    fd.set("odoMode", odoMode);
    fd.set("startOdometer", startOdometer);
    fd.set("distance", distance);
    fd.set("endOdometer", endOdometer);

    const result = editing
      ? await updateShift(shift!.id, undefined, fd)
      : await createShift(undefined, fd);
    setSaving(false);

    if (result.error) {
      setServerError(result.error);
      return;
    }

    if (editing) {
      router.push("/shifts");
      return;
    }

    setSaved(true);
    setStartTime("");
    setEndTime("");
    setLines(lines.map((line) => emptyLine(line.platform)));
    setStartOdometer("");
    setDistance("");
    setEndOdometer("");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-border bg-surface p-5 shadow-md"
    >
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="date" className={labelClasses}>
            Date
          </label>
          <input
            id="date"
            name="date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClasses}
          />
          {errors.date && <p className={errorClasses}>{errors.date}</p>}
        </div>


        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="startTime" className={labelClasses}>
              Start time
            </label>
            <input
              id="startTime"
              name="startTime"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={inputClasses}
            />
            {errors.startTime && (
              <p className={errorClasses}>{errors.startTime}</p>
            )}
          </div>
          <div className="min-w-0">
            <label htmlFor="endTime" className={labelClasses}>
              End time
            </label>
            <input
              id="endTime"
              name="endTime"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className={inputClasses}
            />
            {errors.endTime && (
              <p className={errorClasses}>{errors.endTime}</p>
            )}
          </div>
        </div>

        <EarningLinesEditor
          lines={lines}
          errors={errors}
          moneySymbol={moneySymbol}
          onChange={setLines}
        />

        <fieldset>
          <legend className={labelClasses}>Distance entry</legend>
          <div className="mb-3 flex gap-1 rounded-md bg-surface-raised p-1">
            <button
              type="button"
              onClick={() => {
                setOdoMode("odometer");
                setDistance("");
              }}
              aria-pressed={odoMode === "odometer"}
              className={`flex-1 cursor-pointer rounded-sm py-2 text-[13px] font-semibold transition-colors ${
                odoMode === "odometer"
                  ? "bg-surface shadow-sm"
                  : "text-muted hover:text-text-secondary"
              }`}
            >
              Start odometer
            </button>
            <button
              type="button"
              onClick={() => {
                setOdoMode("distance");
                setStartOdometer("");
              }}
              aria-pressed={odoMode === "distance"}
              className={`flex-1 cursor-pointer rounded-sm py-2 text-[13px] font-semibold transition-colors ${
                odoMode === "distance"
                  ? "bg-surface shadow-sm"
                  : "text-muted hover:text-text-secondary"
              }`}
            >
              Distance covered
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {odoMode === "odometer" ? (
              <div>
                <label htmlFor="startOdometer" className={labelClasses}>
                  Start odometer ({distanceLabel})
                </label>
                <input
                  id="startOdometer"
                  name="startOdometer"
                  inputMode="decimal"
                  placeholder="0"
                  value={startOdometer}
                  onChange={(e) => setStartOdometer(e.target.value)}
                  className={inputClasses}
                />
                {errors.startOdometer && (
                  <p className={errorClasses}>{errors.startOdometer}</p>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="distance" className={labelClasses}>
                  Distance covered ({distanceLabel})
                </label>
                <input
                  id="distance"
                  name="distance"
                  inputMode="decimal"
                  placeholder="0"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  className={inputClasses}
                />
                {errors.distance && (
                  <p className={errorClasses}>{errors.distance}</p>
                )}
              </div>
            )}
            <div>
              <label htmlFor="endOdometer" className={labelClasses}>
                End odometer ({distanceLabel})
              </label>
              <input
                id="endOdometer"
                name="endOdometer"
                inputMode="decimal"
                placeholder="0"
                value={endOdometer}
                onChange={(e) => setEndOdometer(e.target.value)}
                className={inputClasses}
              />
              {errors.endOdometer && (
                <p className={errorClasses}>{errors.endOdometer}</p>
              )}
            </div>
          </div>
        </fieldset>

        {serverError && (
          <p className="rounded-sm border border-danger-muted bg-danger-muted px-3 py-2.5 text-[13px] font-medium text-danger">
            {serverError}
          </p>
        )}

        {saved && (
          <p className="rounded-sm border border-success-muted bg-success-muted px-3 py-2.5 text-[13px] font-medium text-success">
            Shift saved.
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="mt-1 w-full cursor-pointer rounded-md bg-accent py-3 font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving..." : editing ? "Save changes" : "Add shift"}
        </button>
      </div>
    </form>
  );
}
