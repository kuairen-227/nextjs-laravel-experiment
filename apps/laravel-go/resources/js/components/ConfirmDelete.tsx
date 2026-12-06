import { router } from '@inertiajs/react';
import { useState } from 'react';

type Props = { testid: string; url: string; label: string; message: string };

export function ConfirmDelete({ testid, url, label, message }: Props) {
    const [open, setOpen] = useState(false);

    if (!open) {
        return (
            <button
                type="button"
                data-testid={testid}
                className="rounded border border-red-500 px-3 py-1 text-red-700"
                onClick={() => setOpen(true)}
            >
                {label}
            </button>
        );
    }

    return (
        <div role="alertdialog" aria-label={message} className="rounded border border-red-500 p-3">
            <p className="mb-2">{message}</p>
            <div className="flex gap-3">
                <button
                    type="button"
                    data-testid={`${testid}-confirm`}
                    className="rounded bg-red-700 px-3 py-1 text-white"
                    onClick={() => router.delete(url)}
                >
                    削除する
                </button>
                <button
                    type="button"
                    data-testid={`${testid}-cancel`}
                    className="rounded border px-3 py-1"
                    onClick={() => setOpen(false)}
                >
                    キャンセル
                </button>
            </div>
        </div>
    );
}
