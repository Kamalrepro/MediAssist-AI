import { createRoot } from "react-dom/client";
import { AuthProvider } from "@/lib/auth";
import { NavProvider, useNav } from "./nav";
import Landing from "@/components/screens/Landing";
import { Login, Register } from "@/components/screens/Auth";
import Dashboard from "@/components/screens/Dashboard";
import Upload from "@/components/screens/Upload";
import Analysis from "@/components/screens/Analysis";
import Documents from "@/components/screens/Documents";
import Doctors from "@/components/screens/Doctors";
import { Appointments, Book, DoctorProfile } from "@/components/screens/DoctorBooking";
import { Admin, Privacy, Profile } from "@/components/screens/Settings";
import HealthRecord from "@/components/screens/HealthRecord";
import PrivacyPolicy from "@/components/screens/PrivacyPolicy";

const SCREENS = { "": Landing, login: Login, register: Register, dashboard: Dashboard, upload: Upload, analysis: Analysis, documents: Documents, doctors: Doctors, doctor: DoctorProfile, book: Book, appointments: Appointments, profile: Profile, privacy: Privacy, admin: Admin, record: HealthRecord, "privacy-policy": PrivacyPolicy };

function Router() {
  const { current, params } = useNav();
  const Screen = SCREENS[current] ?? Landing;
  return <Screen key={current + JSON.stringify(params)} />;
}

createRoot(document.getElementById("root")!).render(<NavProvider><AuthProvider><Router /></AuthProvider></NavProvider>);
