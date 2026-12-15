/** Разделы формы: навигация и подсчёт ошибок по первому сегменту пути поля. */
export interface FormSection {
  id: string;
  title: string;
  fields: string[];
}

export const FORM_SECTIONS: FormSection[] = [
  {
    id: 'section-personal',
    title: 'А. Личные данные',
    fields: [
      'lastName',
      'firstName',
      'middleName',
      'noMiddleName',
      'birthDate',
      'genderId',
      'citizenshipId',
      'birthCountryId',
      'birthPlace',
      'maritalStatusId',
      'childrenCount',
    ],
  },
  { id: 'section-document', title: 'Б. Документ', fields: ['pinfl', 'inn', 'document'] },
  {
    id: 'section-contacts',
    title: 'В. Контакты и адреса',
    fields: [
      'mobilePhone',
      'extraPhone',
      'personalEmail',
      'workEmail',
      'registrationAddress',
      'actualSameAsRegistration',
      'actualAddress',
    ],
  },
  {
    id: 'section-employment',
    title: 'Г. Трудоустройство',
    fields: [
      'departmentId',
      'positionId',
      'employmentTypeId',
      'contractTypeId',
      'contractNumber',
      'contractDate',
      'hireDate',
      'contractEndDate',
      'probationMonths',
      'salary',
      'workRateId',
      'workScheduleId',
      'managerId',
      'statusId',
      'dismissalDate',
      'dismissalReasonId',
    ],
  },
  { id: 'section-education', title: 'Д. Образование', fields: ['education'] },
  { id: 'section-languages', title: 'Е. Языки', fields: ['languages'] },
  { id: 'section-military', title: 'Ж. Воинский учёт', fields: ['military'] },
  { id: 'section-emergency', title: 'З. Контактные лица', fields: ['emergencyContacts'] },
  { id: 'section-bank', title: 'И. Банковские реквизиты', fields: ['bank'] },
  { id: 'section-other', title: 'К. Прочее', fields: ['note'] },
];

export function sectionOf(path: string): FormSection | undefined {
  const root = path.split('.')[0] ?? '';
  return FORM_SECTIONS.find((s) => s.fields.includes(root));
}
