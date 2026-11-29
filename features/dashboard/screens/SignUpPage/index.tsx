import { redirect } from "next/navigation";
import { SignUpForm } from "./SignUpForm";
import { publicSignUpsAllowed } from "../../lib/authFlow";
import { getFleetBrand } from "../../lib/fleetBrand";

export async function SignUpPage() {
  if (!publicSignUpsAllowed()) {
    redirect('/dashboard/signin');
  }

  return <SignUpForm brand={await getFleetBrand()} />;
}

export default SignUpPage;