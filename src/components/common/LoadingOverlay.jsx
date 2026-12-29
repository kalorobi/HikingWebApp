import './LoadingOverlay.css'

export default function LoadingOverlay({ open, text = 'Betöltés...' }) {
    if (!open) return null;
    return (
        <div className='modal-overlay loadingOverlay'>
            <div className='loadingCard' role='status' aria-live='polite'>
                <span className='loadingSpinner' />
                <span>{text}</span>
            </div>
        </div>
    );
}