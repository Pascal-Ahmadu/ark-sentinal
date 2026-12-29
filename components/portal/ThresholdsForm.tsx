'use client';

import { useActionState } from 'react';
import { updateThresholdsAction } from '@/app/(portal)/officer/actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { Button } from '@/components/ui/button';
import { InputField } from '@/components/ui/input';
import type { ActionState } from '@/lib/server/actions';
import { fieldError } from '@/lib/utils/form-errors';

export function ThresholdsForm({ companyId, liquidityFloorNaira, largeTransferThresholdNaira }: { companyId: string; liquidityFloorNaira: number; largeTransferThresholdNaira: number }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateThresholdsAction, {});
  return (
    <ActionFeedback state={state} pending={pending} successTitle="Thresholds saved">
      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="companyId" value={companyId} />
        <InputField id="liquidityFloor" name="liquidityFloor" type="number" min={0} step={1} inputMode="numeric" label="Minimum liquidity (₦)" defaultValue={state.values?.liquidityFloor ?? String(liquidityFloorNaira)} addon="₦" error={fieldError(state, pending, 'liquidityFloor', 'liquidityFloorKobo')} hint="Low-liquidity alert when the estimated balance falls below this." />
        <InputField id="largeTransferThreshold" name="largeTransferThreshold" type="number" min={1} step={1} inputMode="numeric" label="Large outgoing transfer (₦)" defaultValue={state.values?.largeTransferThreshold ?? String(largeTransferThresholdNaira)} addon="₦" error={fieldError(state, pending, 'largeTransferThreshold', 'largeTransferThresholdKobo')} hint="Alert on any single debit strictly above this." />
        <Button type="submit" size="md" disabled={pending} aria-busy={pending} className="self-start">
          {pending ? 'Saving…' : 'Save thresholds'}
        </Button>
      </form>
    </ActionFeedback>
  );
}
