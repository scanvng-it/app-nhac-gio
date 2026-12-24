/**
 * Bảng tên gọi xưng hô (chuẩn Đà Nẵng – Quảng Nam).
 *
 * Chỉ chứa CHỮ. Logic tính quan hệ nằm ở kinship.ts.
 * Quy tắc địa phương được đối chiếu tài liệu phương ngữ Quảng Nam – Đà Nẵng.
 * Nhà nào có cách gọi riêng có thể điều chỉnh bảng này, không sửa logic.
 */
export const KINSHIP_NAMES = {
  // Trực hệ, đi lên (theo số đời)
  father: 'Bố',
  mother: 'Mẹ',
  grandfather: { noi: 'Ông nội', ngoai: 'Ông ngoại' },
  grandmother: { noi: 'Bà nội', ngoai: 'Bà ngoại' },
  up3: 'Cố',
  up4: 'Kỵ',
  // Trên 4 đời: gọi Tổ theo số đời trong gia phả (doi). Thiếu số đời thì ghi cách mấy đời.
  upFar: (n: number, doi?: number) => (doi && doi > 0 ? `Tổ đời ${doi}` : `Tổ (trên ${n} đời)`),

  // Trực hệ, đi xuống
  son: 'Con trai',
  daughter: 'Con gái',
  child: 'Con',
  grandchild: { noi: 'Cháu nội', ngoai: 'Cháu ngoại' },
  down3: 'Chắt',
  down4: 'Chút',
  down5: 'Chít',
  downFar: (n: number) => `Hậu duệ (dưới ${n} đời)`,

  // Anh chị em
  elderBrother: 'Anh trai',
  elderSister: 'Chị gái',
  youngerBrother: 'Em trai',
  youngerSister: 'Em gái',
  elderUnknownGender: 'Anh/Chị (chưa rõ giới tính)',
  youngerUnknownGender: 'Em (chưa rõ giới tính)',
  elderCousin: { male: 'Anh họ', female: 'Chị họ', unknown: 'Anh/Chị họ (chưa rõ giới tính)' },
  youngerCousin: 'Em họ',

  // Hàng bố mẹ (anh chị em của bố/mẹ, kể cả họ)
  paternal: { elderMale: 'Bác', elderFemale: 'Cô', youngerMale: 'Chú', youngerFemale: 'Cô' },
  // Quảng Nam – Đà Nẵng: anh và em trai của mẹ đều gọi là Cậu;
  // chị và em gái của mẹ đều gọi là Dì (không phân biệt thứ bậc bằng Bác).
  maternal: { elderMale: 'Cậu', elderFemale: 'Dì', youngerMale: 'Cậu', youngerFemale: 'Dì' },
  nephew: 'Cháu',

  // Hàng ông bà (anh chị em của ông bà)
  paternal2: { elderMale: 'Ông bác', elderFemale: 'Bà bác', youngerMale: 'Ông chú', youngerFemale: 'Bà cô' },
  maternal2: { elderMale: 'Ông bác', elderFemale: 'Bà bác', youngerMale: 'Ông cậu', youngerFemale: 'Bà dì' },

  // Vợ chồng, nhiều vợ
  husband: 'Chồng',
  wife: 'Vợ',
  seniorWife: 'Mẹ cả', // con của vợ sau gọi vợ trước của bố (khi thiếu thứ tự vợ)
  juniorWife: 'Mẹ hai / Dì', // con của vợ trước gọi vợ sau của bố (khi thiếu thứ tự vợ)
  // Gọi vợ khác của bố theo thứ tự vợ: 1 Mẹ cả, 2 Mẹ hai, 3 Mẹ ba... Vợ sau mẹ đẻ thì thêm "/ Dì".
  wifeByOrder: (order: number, later: boolean) => {
    const so = ['', 'cả', 'hai', 'ba', 'tư', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười'][order] ?? String(order);
    return `Mẹ ${so}${later ? ' / Dì' : ''}`;
  },
  seniorCoWife: 'Chị', // vợ sau gọi vợ trước của chồng
  juniorCoWife: 'Em', // vợ trước gọi vợ sau của chồng
  stepChild: 'Con', // vợ gọi con chồng do vợ khác sinh

  // Con dâu gọi nhà chồng (khác với cách chồng gọi)
  fatherInLaw: 'Bố chồng',
  motherInLaw: 'Mẹ chồng',
  husbandElderBrother: 'Anh',
  husbandElderSister: 'Chị',
  husbandYoungerBrother: 'Chú',
  husbandYoungerSister: 'Cô',

  // Đổi tên gọi khi người được gọi là VỢ của người trong họ:
  // khoá = cách gọi người chồng, giá trị = cách gọi người vợ.
  wifeOf: {
    'Ông nội': 'Bà nội',
    'Kỵ': 'Tổ', // Cách gọi riêng của gia đình: Hậu gọi Nguyễn Thị Đó là Tổ.
    'Ông ngoại': 'Bà ngoại',
    'Bác': 'Bác',
    'Chú': 'Thím',
    'Cậu': 'Mợ',
    'Ông bác': 'Bà bác',
    'Ông chú': 'Bà thím',
    'Ông cậu': 'Bà mợ',
    'Anh trai': 'Chị dâu',
    'Anh họ': 'Chị dâu',
    'Em trai': 'Em dâu',
    'Em họ': 'Em dâu',
    'Con trai': 'Con dâu',
    'Con': 'Con dâu',
    'Cháu': 'Cháu dâu',
    'Cháu nội': 'Cháu dâu',
    'Cháu ngoại': 'Cháu dâu',
    'Chắt': 'Chắt dâu',
    'Chút': 'Chút dâu',
    'Chít': 'Chít dâu',
  } as Record<string, string>,

  unknown: 'Chưa rõ',
  unknownOrder: 'Chưa rõ thứ tự',
  notConnected: 'Không xác định được',
  self: 'Chính mình',
};
