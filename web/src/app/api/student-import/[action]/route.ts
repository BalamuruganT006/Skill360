import {createDirectoryImport} from '@/lib/directory-import';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const handle=createDirectoryImport('students');
export {handle as GET,handle as POST};
