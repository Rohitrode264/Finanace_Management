export function formatProgramDate(dateStr?: string | null): string {
    if (!dateStr) return 'Not set';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return 'Not set';
    return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

export function toDateInputValue(dateStr?: string | null): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
