import { useEffect, useRef, useState } from 'react'
import './LivePlanTable.css'

// A táblázat oszlopai: melyik mezőt mutatja, és mi a fejléc felirata
const COLUMNS = [
    { key: 'id', label: 'id' },
    { key: 'plan_name', label: 'Név' },
    { key: 'mountain', label: 'hegy' },
    { key: 'length', label: 'km' },
    { key: 'is_ready', label: 'R', isFlag: true },
    { key: 'is_active', label: 'A', isFlag: true },
];

function comparePlans(a, b, { key, isFlag, direction }) {
    // az x / - oszlopoknál a hiányzó érték is "hamis"
    const x = isFlag ? Boolean(a[key]) : a[key];
    const y = isFlag ? Boolean(b[key]) : b[key];

    // az üres értékek mindkét irányban a lista végére kerülnek
    const xEmpty = x == null || x === '';
    const yEmpty = y == null || y === '';
    if (xEmpty || yEmpty) return xEmpty - yEmpty;

    const result = typeof x === 'string'
        ? x.localeCompare(String(y), 'hu', { numeric: true }) // magyar ábécé szerint
        : x - y;

    return direction === 'asc' ? result : -result;
}

function AddRow({ plan, isExpanded, isSelected, onRowClick }) {
    const rowRef = useRef(null);

    // a térképről kijelölt terv sorára görgetünk (a táblázat a saját dobozában görög)
    useEffect(() => {
        if (isSelected) rowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [isSelected]);

    // ';'-vel elválasztott url-ek; az üres darabokat (pl. záró ';') kihagyjuk
    const links = (plan.link ?? '').split(';').map(url => url.trim()).filter(Boolean);

    return (
        <>
            <tr ref={rowRef} className={isSelected ? 'plan_tr_selected' : ''} onClick={() => onRowClick(plan)}>
                <td>{plan.id}</td><td>{plan.plan_name}</td><td>{plan.mountain}</td>
                <td>{plan.length != null ? `${plan.length.toFixed(1)} km` : '–'}</td>
                <td className={plan.is_ready ? 'plan_td_active' :''}>{plan.is_ready? 'x' : '-'}</td>
                <td className={plan.is_active ? 'plan_td_active' :''}>{plan.is_active? 'x' : '-'}</td>
            </tr>
            {isExpanded && (
                <tr className='plan_expanded_row'>
                    <td colSpan={COLUMNS.length}>
                        <div className='plan-details'>
                            <p><strong>Leírás:</strong> {plan.description}</p>
                            {links.length > 0 && (
                                <div className='plan-links'>
                                    {links.map((url, index) => (
                                        <a key={index} href={url} target='_blank' rel='noopener noreferrer'>
                                            link{index + 1}
                                        </a>
                                    ))}
                                </div>
                            )}
                            {/* stb. */}
                        </div>
                    </td>
                </tr>
            )}
        </>
    );
}

export default function LivePlanTable({planedRoutes, selectedPlan, setSelectedPlan}) {
    const [expandedId, setExpandedId] = useState(null);
    const [syncedId, setSyncedId] = useState(null);

    // ha a kijelölés kívülről (a térképről) változik, a sor is kinyílik
    const selectedId = selectedPlan?.id ?? null;
    if (selectedId !== syncedId) {
        setSyncedId(selectedId);
        setExpandedId(selectedId);
    }
    const [sort, setSort] = useState({ key: 'id', direction: 'asc' }); // alapból id szerint növekvő

    if(!planedRoutes) return null;

    function handleRowClick(plan) {
        setExpandedId(prevId => prevId === plan.id ? null : plan.id);
        setSelectedPlan(plan);
    }

    function handleHeaderClick({ key, isFlag }) {
        setSort(prev => ({
            key,
            isFlag,
            // ugyanarra az oszlopra kattintva vált az irány, új oszlopnál növekvővel indul
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
        }));
    }

    // másolatot rendezünk, mert a sort() helyben módosítaná a propot
    const sortedRoutes = [...planedRoutes].sort((a, b) => comparePlans(a, b, sort));

    return (
        <div className='plan_table_wrapper layout-content'>
            <table className='table plan_table'>
                <thead>
                <tr>
                    {COLUMNS.map((column) => (
                        <th
                            key={column.key}
                            data-label={column.label}
                            className={sort.key === column.key ? 'plan_th_sorted' : ''}
                            aria-sort={sort.key === column.key
                                ? (sort.direction === 'asc' ? 'ascending' : 'descending')
                                : undefined}
                            onClick={() => handleHeaderClick(column)}
                        >
                            {column.label}
                        </th>
                    ))}
                </tr>
                </thead>
                <tbody>
                    {sortedRoutes.map((plan) => (
                        <AddRow
                            key={plan.id}
                            plan={plan}
                            isExpanded={expandedId === plan.id}
                            isSelected={selectedId === plan.id}
                            onRowClick={handleRowClick}
                        />
                    ))}
                </tbody>
            </table>
        </div>
    )
}