import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import LoadingOverlay from "../../components/common/LoadingOverlay";

export default function ProtectedRoute({ children }) {

    const { user, loading } = useAuth();

    if (loading)
        return <LoadingOverlay open />;

    if (!user)
        return (
            <Navigate
                to="/login"
                replace
                state={{ from: location.pathname }}
            />
        );

    return children;
}