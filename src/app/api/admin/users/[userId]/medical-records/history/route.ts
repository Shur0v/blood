import { withActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { medicalAuditUser, medicalFailure, MedicalError } from '@/src/backend/utils/medicalPrivacy';

export const runtime = 'nodejs';
async function handlePOST(req: Request, {params}:{params:Promise<{userId:string}>}) {
  try {const {userId}=await params;await medicalAuditUser(req,userId);throw new MedicalError('Clinical record access requires an authorized visit.',403);}
  catch(error){return medicalFailure(error);}
}

export const POST = withActiveAdmin(handlePOST);
