import type { ReactNode } from 'react';

export const inputClass =
    'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none';
export const buttonClass =
    'inline-flex items-center rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
export const subtleButtonClass =
    'inline-flex items-center rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50';
export const dangerButtonClass =
    'inline-flex items-center rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700';
export const linkClass = 'text-blue-700 underline hover:text-blue-900';

export function Field({
    id,
    label,
    error,
    children,
}: {
    id: string;
    label: string;
    error?: string;
    children: ReactNode;
}) {
    return (
        <div className="space-y-1">
            <label htmlFor={id} className="block text-sm font-medium text-slate-700">
                {label}
            </label>
            {children}
            {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
    );
}

/** One summary of every rejected input on the screen. */
export function FormError({ errors }: { errors: Record<string, string> }) {
    const messages = Object.values(errors);

    if (messages.length === 0) {
        return null;
    }

    return (
        <div data-testid="form-error" role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
            <ul className="list-inside list-disc">
                {messages.map((message, index) => (
                    <li key={index}>{message}</li>
                ))}
            </ul>
        </div>
    );
}

export function EmptyState({ children }: { children: ReactNode }) {
    return (
        <div data-testid="empty-state" className="rounded border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
            {children}
        </div>
    );
}
