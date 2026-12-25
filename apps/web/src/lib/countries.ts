export interface CountryInfo {
  code: string; // ISO 3166-1 alpha-2, e.g. "IN"
  name: string; // "India"
  dialCode: string; // "+91"
  flag: string; // "🇮🇳"
  demonym: string; // "Indian"
  phoneMin: number; // Minimum national digits (excluding dial code)
  phoneMax: number; // Maximum national digits (excluding dial code)
  phonePattern?: string; // Optional regex for national digits
  phoneExample?: string; // Example local format shown in placeholder & errors
  aliases?: string[]; // Common abbreviations or alternate names
}

function c(
  code: string,
  name: string,
  dialCode: string,
  flag: string,
  demonym: string,
  phoneMin: number,
  phoneMax: number,
  phoneExample?: string,
  phonePattern?: string,
  aliases?: string[],
): CountryInfo {
  return {
    code,
    name,
    dialCode,
    flag,
    demonym,
    phoneMin,
    phoneMax,
    ...(phonePattern ? { phonePattern } : {}),
    ...(phoneExample ? { phoneExample } : {}),
    ...(aliases ? { aliases } : {}),
  };
}

export const DEFAULT_COUNTRY: CountryInfo = c(
  'IN',
  'India',
  '+91',
  '🇮🇳',
  'Indian',
  10,
  10,
  '98765 43210',
  '^[6-9]\\d{9}$',
  ['Bharat', 'Hindustan'],
);

export const COUNTRIES: CountryInfo[] = [
  DEFAULT_COUNTRY,
  c('US', 'United States', '+1', '🇺🇸', 'American', 10, 10, '(555) 234-5678', '^[2-9]\\d{2}[2-9]\\d{6}$', ['USA', 'America', 'United States of America']),
  c('GB', 'United Kingdom', '+44', '🇬🇧', 'British', 10, 11, '7700 900123', '^(?:0[1-9]\\d{8,9}|[1-9]\\d{9})$', ['UK', 'Britain', 'England', 'Great Britain']),
  c('AE', 'United Arab Emirates', '+971', '🇦🇪', 'Emirati', 9, 9, '50 123 4567', '^[2-9]\\d{8}$', ['UAE', 'Dubai', 'Abu Dhabi']),
  c('CA', 'Canada', '+1', '🇨🇦', 'Canadian', 10, 10, '(416) 555-0198', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('AU', 'Australia', '+61', '🇦🇺', 'Australian', 9, 9, '412 345 678', '^[2-9]\\d{8}$'),
  c('SG', 'Singapore', '+65', '🇸🇬', 'Singaporean', 8, 8, '8123 4567', '^[3689]\\d{7}$'),
  c('SA', 'Saudi Arabia', '+966', '🇸🇦', 'Saudi', 9, 9, '50 123 4567', '^[1-9]\\d{8}$', ['KSA']),
  c('DE', 'Germany', '+49', '🇩🇪', 'German', 10, 11, '151 23456789', '^[1-9]\\d{9,10}$', ['Deutschland']),
  c('FR', 'France', '+33', '🇫🇷', 'French', 9, 9, '6 12 34 56 78', '^[1-9]\\d{8}$'),
  c('JP', 'Japan', '+81', '🇯🇵', 'Japanese', 10, 10, '90 1234 5678', '^[1-9]\\d{9}$'),
  c('CN', 'China', '+86', '🇨🇳', 'Chinese', 11, 11, '138 0013 8000', '^1[3-9]\\d{9}$', ['PRC']),

  // Rest of World (Alphabetical)
  c('AF', 'Afghanistan', '+93', '🇦🇫', 'Afghan', 9, 9, '70 123 4567', '^[2-9]\\d{8}$'),
  c('AL', 'Albania', '+355', '🇦🇱', 'Albanian', 9, 9, '67 212 3456', '^[2-9]\\d{8}$'),
  c('DZ', 'Algeria', '+213', '🇩🇿', 'Algerian', 9, 9, '551 23 45 67', '^[1-9]\\d{8}$'),
  c('AD', 'Andorra', '+376', '🇦🇩', 'Andorran', 6, 9, '312 345'),
  c('AO', 'Angola', '+244', '🇦🇴', 'Angolan', 9, 9, '923 123 456'),
  c('AG', 'Antigua and Barbuda', '+1', '🇦🇬', 'Antiguan', 10, 10, '268 464 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('AR', 'Argentina', '+54', '🇦🇷', 'Argentine', 10, 11, '11 2345 6789'),
  c('AM', 'Armenia', '+374', '🇦🇲', 'Armenian', 8, 8, '77 123456'),
  c('AT', 'Austria', '+43', '🇦🇹', 'Austrian', 10, 12, '664 1234567'),
  c('AZ', 'Azerbaijan', '+994', '🇦🇿', 'Azerbaijani', 9, 9, '40 123 45 67'),
  c('BS', 'Bahamas', '+1', '🇧🇸', 'Bahamian', 10, 10, '242 359 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('BH', 'Bahrain', '+973', '🇧🇭', 'Bahraini', 8, 8, '3600 1234', '^[136789]\\d{7}$'),
  c('BD', 'Bangladesh', '+880', '🇧🇩', 'Bangladeshi', 10, 10, '1712 345678', '^1[3-9]\\d{8}$'),
  c('BB', 'Barbados', '+1', '🇧🇧', 'Barbadian', 10, 10, '246 250 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('BY', 'Belarus', '+375', '🇧🇾', 'Belarusian', 9, 9, '29 491 19 11'),
  c('BE', 'Belgium', '+32', '🇧🇪', 'Belgian', 8, 9, '470 12 34 56'),
  c('BZ', 'Belize', '+501', '🇧🇿', 'Belizean', 7, 7, '622 1234'),
  c('BJ', 'Benin', '+229', '🇧🇯', 'Beninese', 8, 10, '90 01 12 34'),
  c('BT', 'Bhutan', '+975', '🇧🇹', 'Bhutanese', 8, 8, '17 12 34 56'),
  c('BO', 'Bolivia', '+591', '🇧🇴', 'Bolivian', 8, 8, '71234567'),
  c('BA', 'Bosnia and Herzegovina', '+387', '🇧🇦', 'Bosnian', 8, 9, '61 123 456'),
  c('BW', 'Botswana', '+267', '🇧🇼', 'Motswana', 7, 8, '71 123 456'),
  c('BR', 'Brazil', '+55', '🇧🇷', 'Brazilian', 10, 11, '11 96123 4567'),
  c('BN', 'Brunei', '+673', '🇧🇳', 'Bruneian', 7, 7, '712 3456'),
  c('BG', 'Bulgaria', '+359', '🇧🇬', 'Bulgarian', 8, 9, '48 123 456'),
  c('BF', 'Burkina Faso', '+226', '🇧🇫', 'Burkinabe', 8, 8, '70 12 34 56'),
  c('BI', 'Burundi', '+257', '🇧🇮', 'Burundian', 8, 8, '79 561 234'),
  c('CV', 'Cabo Verde', '+238', '🇨🇻', 'Cape Verdean', 7, 7, '991 1234', undefined, ['Cape Verde']),
  c('KH', 'Cambodia', '+855', '🇰🇭', 'Cambodian', 8, 9, '91 234 567'),
  c('CM', 'Cameroon', '+237', '🇨🇲', 'Cameroonian', 9, 9, '6 71 23 45 67'),
  c('CF', 'Central African Republic', '+236', '🇨🇫', 'Central African', 8, 8, '70 01 23 45'),
  c('TD', 'Chad', '+235', '🇹🇩', 'Chadian', 8, 8, '63 01 23 45'),
  c('CL', 'Chile', '+56', '🇨🇱', 'Chilean', 9, 9, '9 2123 4567'),
  c('CO', 'Colombia', '+57', '🇨🇴', 'Colombian', 10, 10, '321 1234567'),
  c('KM', 'Comoros', '+269', '🇰🇲', 'Comorian', 7, 7, '321 2345'),
  c('CG', 'Congo', '+242', '🇨🇬', 'Congolese', 9, 9, '06 123 4567'),
  c('CD', 'Congo (DRC)', '+243', '🇨🇩', 'Congolese', 9, 9, '991 234 567', undefined, ['DR Congo', 'Democratic Republic of the Congo']),
  c('CR', 'Costa Rica', '+506', '🇨🇷', 'Costa Rican', 8, 8, '8312 3456'),
  c('CI', "Cote d'Ivoire", '+225', '🇨🇮', 'Ivorian', 10, 10, '01 23 45 67 89', undefined, ['Ivory Coast']),
  c('HR', 'Croatia', '+385', '🇭🇷', 'Croatian', 8, 9, '91 234 5678'),
  c('CU', 'Cuba', '+53', '🇨🇺', 'Cuban', 8, 8, '5 1234567'),
  c('CY', 'Cyprus', '+357', '🇨🇾', 'Cypriot', 8, 8, '96 123456'),
  c('CZ', 'Czech Republic', '+420', '🇨🇿', 'Czech', 9, 9, '601 123 456', undefined, ['Czechia']),
  c('DK', 'Denmark', '+45', '🇩🇰', 'Danish', 8, 8, '32 12 34 56'),
  c('DJ', 'Djibouti', '+253', '🇩🇯', 'Djiboutian', 8, 8, '77 83 10 01'),
  c('DM', 'Dominica', '+1', '🇩🇲', 'Dominican', 10, 10, '767 225 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('DO', 'Dominican Republic', '+1', '🇩🇴', 'Dominican', 10, 10, '809 234 5678', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('EC', 'Ecuador', '+593', '🇪🇨', 'Ecuadorian', 9, 9, '99 123 4567'),
  c('EG', 'Egypt', '+20', '🇪🇬', 'Egyptian', 10, 10, '10 0123 4567'),
  c('SV', 'El Salvador', '+503', '🇸🇻', 'Salvadoran', 8, 8, '7012 3456'),
  c('GQ', 'Equatorial Guinea', '+240', '🇬🇶', 'Equatorial Guinean', 9, 9, '222 123 456'),
  c('ER', 'Eritrea', '+291', '🇪🇷', 'Eritrean', 7, 7, '712 3456'),
  c('EE', 'Estonia', '+372', '🇪🇪', 'Estonian', 7, 8, '5123 4567'),
  c('SZ', 'Eswatini', '+268', '🇸🇿', 'Swazi', 8, 8, '7612 3456', undefined, ['Swaziland']),
  c('ET', 'Ethiopia', '+251', '🇪🇹', 'Ethiopian', 9, 9, '91 123 4567'),
  c('FJ', 'Fiji', '+679', '🇫🇯', 'Fijian', 7, 7, '701 2345'),
  c('FI', 'Finland', '+358', '🇫🇮', 'Finnish', 8, 10, '41 2345678'),
  c('GA', 'Gabon', '+241', '🇬🇦', 'Gabonese', 7, 8, '06 03 12 34'),
  c('GM', 'Gambia', '+220', '🇬🇲', 'Gambian', 7, 7, '301 2345'),
  c('GE', 'Georgia', '+995', '🇬🇪', 'Georgian', 9, 9, '555 12 34 56'),
  c('GH', 'Ghana', '+233', '🇬🇭', 'Ghanaian', 9, 9, '23 123 4567'),
  c('GR', 'Greece', '+30', '🇬🇷', 'Greek', 10, 10, '691 234 5678'),
  c('GD', 'Grenada', '+1', '🇬🇩', 'Grenadian', 10, 10, '473 403 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('GT', 'Guatemala', '+502', '🇬🇹', 'Guatemalan', 8, 8, '5123 4567'),
  c('GN', 'Guinea', '+224', '🇬🇳', 'Guinean', 9, 9, '601 12 34 56'),
  c('GW', 'Guinea-Bissau', '+245', '🇬🇼', 'Bissau-Guinean', 7, 9, '955 012 345'),
  c('GY', 'Guyana', '+592', '🇬🇾', 'Guyanese', 7, 7, '609 1234'),
  c('HT', 'Haiti', '+509', '🇭🇹', 'Haitian', 8, 8, '3410 1234'),
  c('HN', 'Honduras', '+504', '🇭🇳', 'Honduran', 8, 8, '9123 4567'),
  c('HK', 'Hong Kong', '+852', '🇭🇰', 'Hong Konger', 8, 8, '5123 4567'),
  c('HU', 'Hungary', '+36', '🇭🇺', 'Hungarian', 9, 9, '20 123 4567'),
  c('IS', 'Iceland', '+354', '🇮🇸', 'Icelandic', 7, 7, '611 1234'),
  c('ID', 'Indonesia', '+62', '🇮🇩', 'Indonesian', 9, 12, '812 345 6789'),
  c('IR', 'Iran', '+98', '🇮🇷', 'Iranian', 10, 10, '912 345 6789'),
  c('IQ', 'Iraq', '+964', '🇮🇶', 'Iraqi', 10, 10, '790 123 4567'),
  c('IE', 'Ireland', '+353', '🇮🇪', 'Irish', 9, 9, '85 012 3456'),
  c('IL', 'Israel', '+972', '🇮🇱', 'Israeli', 9, 9, '50 234 5678'),
  c('IT', 'Italy', '+39', '🇮🇹', 'Italian', 9, 11, '312 345 6789'),
  c('JM', 'Jamaica', '+1', '🇯🇲', 'Jamaican', 10, 10, '876 210 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('JO', 'Jordan', '+962', '🇯🇴', 'Jordanian', 9, 9, '79 012 3456'),
  c('KZ', 'Kazakhstan', '+7', '🇰🇿', 'Kazakh', 10, 10, '701 000 1234'),
  c('KE', 'Kenya', '+254', '🇰🇪', 'Kenyan', 9, 9, '712 123456'),
  c('KI', 'Kiribati', '+686', '🇰🇮', 'I-Kiribati', 5, 8, '720 01234'),
  c('KW', 'Kuwait', '+965', '🇰🇼', 'Kuwaiti', 8, 8, '500 12345', '^[12569]\\d{7}$'),
  c('KG', 'Kyrgyzstan', '+996', '🇰🇬', 'Kyrgyz', 9, 9, '700 123 456'),
  c('LA', 'Laos', '+856', '🇱🇦', 'Lao', 8, 10, '20 2312 3456'),
  c('LV', 'Latvia', '+371', '🇱🇻', 'Latvian', 8, 8, '21 234 567'),
  c('LB', 'Lebanon', '+961', '🇱🇧', 'Lebanese', 7, 8, '71 123 456'),
  c('LS', 'Lesotho', '+266', '🇱🇸', 'Mosotho', 8, 8, '5012 3456'),
  c('LR', 'Liberia', '+231', '🇱🇷', 'Liberian', 7, 9, '77 012 3456'),
  c('LY', 'Libya', '+218', '🇱🇾', 'Libyan', 9, 9, '91 2345678'),
  c('LI', 'Liechtenstein', '+423', '🇱🇮', 'Liechtensteiner', 7, 9, '660 2345'),
  c('LT', 'Lithuania', '+370', '🇱🇹', 'Lithuanian', 8, 8, '612 34567'),
  c('LU', 'Luxembourg', '+352', '🇱🇺', 'Luxembourger', 8, 9, '628 123 456'),
  c('MO', 'Macau', '+853', '🇲🇴', 'Macanese', 8, 8, '6612 3456'),
  c('MG', 'Madagascar', '+261', '🇲🇬', 'Malagasy', 9, 9, '32 12 345 67'),
  c('MW', 'Malawi', '+265', '🇲🇼', 'Malawian', 9, 9, '991 23 45 67'),
  c('MY', 'Malaysia', '+60', '🇲🇾', 'Malaysian', 9, 10, '12 345 6789'),
  c('MV', 'Maldives', '+960', '🇲🇻', 'Maldivian', 7, 7, '771 2345'),
  c('ML', 'Mali', '+223', '🇲🇱', 'Malian', 8, 8, '65 01 23 45'),
  c('MT', 'Malta', '+356', '🇲🇹', 'Maltese', 8, 8, '9696 1234'),
  c('MH', 'Marshall Islands', '+692', '🇲🇭', 'Marshallese', 7, 7, '235 1234'),
  c('MR', 'Mauritania', '+222', '🇲🇷', 'Mauritanian', 8, 8, '22 12 34 56'),
  c('MU', 'Mauritius', '+230', '🇲🇺', 'Mauritian', 8, 8, '5251 2345'),
  c('MX', 'Mexico', '+52', '🇲🇽', 'Mexican', 10, 10, '222 123 4567'),
  c('FM', 'Micronesia', '+691', '🇫🇲', 'Micronesian', 7, 7, '350 1234'),
  c('MD', 'Moldova', '+373', '🇲🇩', 'Moldovan', 8, 8, '621 12 345'),
  c('MC', 'Monaco', '+377', '🇲🇨', 'Monegasque', 8, 9, '6 12 34 56 78'),
  c('MN', 'Mongolia', '+976', '🇲🇳', 'Mongolian', 8, 8, '8812 3456'),
  c('ME', 'Montenegro', '+382', '🇲🇪', 'Montenegrin', 8, 8, '67 622 901'),
  c('MA', 'Morocco', '+212', '🇲🇦', 'Moroccan', 9, 9, '650 123456'),
  c('MZ', 'Mozambique', '+258', '🇲🇿', 'Mozambican', 9, 9, '82 123 4567'),
  c('MM', 'Myanmar', '+95', '🇲🇲', 'Burmese', 8, 10, '9 212 3456', undefined, ['Burma']),
  c('NA', 'Namibia', '+264', '🇳🇦', 'Namibian', 8, 9, '81 123 4567'),
  c('NR', 'Nauru', '+674', '🇳🇷', 'Nauruan', 7, 7, '555 1234'),
  c('NP', 'Nepal', '+977', '🇳🇵', 'Nepalese', 8, 10, '984 123 4567'),
  c('NL', 'Netherlands', '+31', '🇳🇱', 'Dutch', 9, 9, '6 12345678', undefined, ['Holland']),
  c('NZ', 'New Zealand', '+64', '🇳🇿', 'New Zealander', 8, 10, '21 123 4567'),
  c('NI', 'Nicaragua', '+505', '🇳🇮', 'Nicaraguan', 8, 8, '8123 4567'),
  c('NE', 'Niger', '+227', '🇳🇪', 'Nigerien', 8, 8, '93 12 34 56'),
  c('NG', 'Nigeria', '+234', '🇳🇬', 'Nigerian', 10, 10, '802 123 4567'),
  c('KP', 'North Korea', '+850', '🇰🇵', 'North Korean', 8, 10, '192 123 4567'),
  c('MK', 'North Macedonia', '+389', '🇲🇰', 'Macedonian', 8, 8, '72 345 678', undefined, ['Macedonia']),
  c('NO', 'Norway', '+47', '🇳🇴', 'Norwegian', 8, 8, '406 12 345'),
  c('OM', 'Oman', '+968', '🇴🇲', 'Omani', 8, 8, '9212 3456', '^[279]\\d{7}$'),
  c('PK', 'Pakistan', '+92', '🇵🇰', 'Pakistani', 10, 10, '301 2345678', '^3\\d{9}$'),
  c('PW', 'Palau', '+680', '🇵🇼', 'Palauan', 7, 7, '620 1234'),
  c('PS', 'Palestine', '+970', '🇵🇸', 'Palestinian', 9, 9, '59 123 4567'),
  c('PA', 'Panama', '+507', '🇵🇦', 'Panamanian', 8, 8, '6123 4567'),
  c('PG', 'Papua New Guinea', '+675', '🇵🇬', 'Papua New Guinean', 8, 8, '7012 3456'),
  c('PY', 'Paraguay', '+595', '🇵🇾', 'Paraguayan', 9, 9, '961 456789'),
  c('PE', 'Peru', '+51', '🇵🇪', 'Peruvian', 9, 9, '912 345 678'),
  c('PH', 'Philippines', '+63', '🇵🇭', 'Filipino', 10, 10, '905 123 4567'),
  c('PL', 'Poland', '+48', '🇵🇱', 'Polish', 9, 9, '512 345 678'),
  c('PT', 'Portugal', '+351', '🇵🇹', 'Portuguese', 9, 9, '912 345 678'),
  c('QA', 'Qatar', '+974', '🇶🇦', 'Qatari', 8, 8, '3312 3456', '^[34567]\\d{7}$'),
  c('RO', 'Romania', '+40', '🇷🇴', 'Romanian', 9, 9, '712 034 567'),
  c('RU', 'Russia', '+7', '🇷🇺', 'Russian', 10, 10, '912 345 67 89'),
  c('RW', 'Rwanda', '+250', '🇷🇼', 'Rwandan', 9, 9, '720 123 456'),
  c('KN', 'Saint Kitts and Nevis', '+1', '🇰🇳', 'Kittitian', 10, 10, '869 765 2917', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('LC', 'Saint Lucia', '+1', '🇱🇨', 'Saint Lucian', 10, 10, '758 284 5678', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('VC', 'Saint Vincent and the Grenadines', '+1', '🇻🇨', 'Vincentian', 10, 10, '784 430 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('WS', 'Samoa', '+685', '🇼🇸', 'Samoan', 7, 7, '721 2345'),
  c('SM', 'San Marino', '+378', '🇸🇲', 'Sammarinese', 6, 10, '66 66 12 12'),
  c('ST', 'Sao Tome and Principe', '+239', '🇸🇹', 'Santomean', 7, 7, '981 2345'),
  c('SN', 'Senegal', '+221', '🇸🇳', 'Senegalese', 9, 9, '70 123 45 67'),
  c('RS', 'Serbia', '+381', '🇷🇸', 'Serbian', 8, 9, '60 1234567'),
  c('SC', 'Seychelles', '+248', '🇸🇨', 'Seychellois', 7, 7, '2 510 123'),
  c('SL', 'Sierra Leone', '+232', '🇸🇱', 'Sierra Leonean', 8, 8, '25 123456'),
  c('SK', 'Slovakia', '+421', '🇸🇰', 'Slovak', 9, 9, '912 123 456'),
  c('SI', 'Slovenia', '+386', '🇸🇮', 'Slovenian', 8, 8, '31 234 567'),
  c('SB', 'Solomon Islands', '+677', '🇸🇧', 'Solomon Islander', 7, 7, '742 1234'),
  c('SO', 'Somalia', '+252', '🇸🇴', 'Somali', 8, 9, '71 123 456'),
  c('ZA', 'South Africa', '+27', '🇿🇦', 'South African', 9, 9, '71 123 4567'),
  c('KR', 'South Korea', '+82', '🇰🇷', 'South Korean', 9, 11, '10 2000 0000', undefined, ['Korea', 'Republic of Korea']),
  c('SS', 'South Sudan', '+211', '🇸🇸', 'South Sudanese', 9, 9, '977 123 456'),
  c('ES', 'Spain', '+34', '🇪🇸', 'Spanish', 9, 9, '612 34 56 78'),
  c('LK', 'Sri Lanka', '+94', '🇱🇰', 'Sri Lankan', 9, 9, '71 234 5678', '^[1-9]\\d{8}$'),
  c('SD', 'Sudan', '+249', '🇸🇩', 'Sudanese', 9, 9, '91 123 1234'),
  c('SR', 'Suriname', '+597', '🇸🇷', 'Surinamese', 7, 7, '741 2345'),
  c('SE', 'Sweden', '+46', '🇸🇪', 'Swedish', 9, 9, '70 123 45 67'),
  c('CH', 'Switzerland', '+41', '🇨🇭', 'Swiss', 9, 9, '78 123 45 67'),
  c('SY', 'Syria', '+963', '🇸🇾', 'Syrian', 9, 9, '944 567 890'),
  c('TW', 'Taiwan', '+886', '🇹🇼', 'Taiwanese', 9, 9, '912 345 678'),
  c('TJ', 'Tajikistan', '+992', '🇹🇯', 'Tajik', 9, 9, '917 12 3456'),
  c('TZ', 'Tanzania', '+255', '🇹🇿', 'Tanzanian', 9, 9, '621 234 567'),
  c('TH', 'Thailand', '+66', '🇹🇭', 'Thai', 9, 9, '81 234 5678'),
  c('TL', 'Timor-Leste', '+670', '🇹🇱', 'Timorese', 8, 8, '7721 2345', undefined, ['East Timor']),
  c('TG', 'Togo', '+228', '🇹🇬', 'Togolese', 8, 8, '90 11 23 45'),
  c('TO', 'Tonga', '+676', '🇹🇴', 'Tongan', 7, 7, '771 5123'),
  c('TT', 'Trinidad and Tobago', '+1', '🇹🇹', 'Trinidadian', 10, 10, '868 291 1234', '^[2-9]\\d{2}[2-9]\\d{6}$'),
  c('TN', 'Tunisia', '+216', '🇹🇳', 'Tunisian', 8, 8, '20 123 456'),
  c('TR', 'Turkey', '+90', '🇹🇷', 'Turkish', 10, 10, '501 234 56 78', undefined, ['Turkiye']),
  c('TM', 'Turkmenistan', '+993', '🇹🇲', 'Turkmen', 8, 8, '66 123456'),
  c('TV', 'Tuvalu', '+688', '🇹🇻', 'Tuvaluan', 5, 7, '901234'),
  c('UG', 'Uganda', '+256', '🇺🇬', 'Ugandan', 9, 9, '712 345678'),
  c('UA', 'Ukraine', '+380', '🇺🇦', 'Ukrainian', 9, 9, '50 123 4567'),
  c('UY', 'Uruguay', '+598', '🇺🇾', 'Uruguayan', 8, 8, '94 231 234'),
  c('UZ', 'Uzbekistan', '+998', '🇺🇿', 'Uzbek', 9, 9, '91 234 56 78'),
  c('VU', 'Vanuatu', '+678', '🇻🇺', 'Ni-Vanuatu', 7, 7, '591 2345'),
  c('VA', 'Vatican City', '+379', '🇻🇦', 'Vatican', 6, 10, '06 6988 1234', undefined, ['Holy See']),
  c('VE', 'Venezuela', '+58', '🇻🇪', 'Venezuelan', 10, 10, '412 1234567'),
  c('VN', 'Vietnam', '+84', '🇻🇳', 'Vietnamese', 9, 10, '91 234 56 78'),
  c('YE', 'Yemen', '+967', '🇾🇪', 'Yemeni', 9, 9, '712 345 678'),
  c('ZM', 'Zambia', '+260', '🇿🇲', 'Zambian', 9, 9, '95 5123456'),
  c('ZW', 'Zimbabwe', '+263', '🇿🇼', 'Zimbabwean', 9, 9, '71 234 5678'),
];

/**
 * Searches countries across name, ISO code, demonym, aliases, or dial code.
 */
export function searchCountries(query: string): CountryInfo[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return COUNTRIES;
  const cleanQ = q.startsWith('+') ? q.slice(1) : q;

  return COUNTRIES.filter((item) => {
    return (
      item.name.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      item.demonym.toLowerCase().includes(q) ||
      item.dialCode.includes(q) ||
      item.dialCode.replace('+', '').includes(cleanQ) ||
      (item.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false)
    );
  });
}

/**
 * Finds country by exact name, demonym, ISO code, dial code, or alias.
 */
export function findCountry(val?: string | null): CountryInfo | undefined {
  if (!val) return undefined;
  const raw = val.trim();
  const v = raw.toLowerCase();
  return COUNTRIES.find(
    (item) =>
      item.name.toLowerCase() === v ||
      item.code.toLowerCase() === v ||
      item.demonym.toLowerCase() === v ||
      item.dialCode === raw ||
      (item.aliases?.some((a) => a.toLowerCase() === v) ?? false),
  );
}

/**
 * Parses an existing phone string (e.g. "+1 2025550143" or "+919876543210")
 * into matching country info and local national number.
 */
export function parsePhoneNumber(phone?: string | null): { country: CountryInfo; localNumber: string } {
  if (!phone || !phone.trim()) {
    return { country: DEFAULT_COUNTRY, localNumber: '' };
  }
  const clean = phone.trim();

  // Sort longest dial code first so +971 matches before +9, preserving list order on ties (+1 -> US)
  const sorted = [...COUNTRIES].sort((a, b) => b.dialCode.length - a.dialCode.length);
  for (const item of sorted) {
    if (clean.startsWith(item.dialCode)) {
      const rest = clean.slice(item.dialCode.length).trim();
      return { country: item, localNumber: rest };
    }
  }

  return { country: DEFAULT_COUNTRY, localNumber: clean };
}
