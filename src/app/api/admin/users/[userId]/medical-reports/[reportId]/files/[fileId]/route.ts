import { withActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { medicalAuditUser, medicalFailure, MedicalError } from '@/src/backend/utils/medicalPrivacy';

export const runtime = 'nodejs';
async function handleGET(req: Request, {params}:{params:Promise<{userId:string;reportId:string;fileId:string}>}) {
  try {const {userId}=await params;await medicalAuditUser(req,userId);throw new MedicalError('Clinical record access requires an authorized visit.',403);}
  catch(error){return medicalFailure(error);}
}

export const GET = withActiveAdmin(handleGET);
