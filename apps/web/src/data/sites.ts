interface BarberSite {
  slug: string;
  name: string;
  category: string;
  district: string;
  city: string;
  street: string;
  neighborhood: string;
  maps: string;
  directions: string;
  theme?: 'dark';
  hero: { src: string; alt: string; caption?: string };
  gallery?: { src: string; alt: string }[];
}

export const sites: BarberSite[] = [{
  theme: 'dark',
  hero: {
    src: '/images/boxers-chair.png',
    alt: 'Sillón clásico de barbería en un interior oscuro',
    caption: 'Imagen conceptual',
  },
  slug: 'boxers-zona-real',
  name: 'BOXERS',
  category: 'Barbershop',
  district: 'Zona Real',
  city: 'Zapopan, Jalisco',
  street: 'Av. General Ramón Corona 2401, local 11A',
  neighborhood: 'La Mojonera, Zapopan',
  maps: 'https://maps.google.com/?cid=16345489803163410698',
  directions: 'https://www.google.com/maps/dir/?api=1&destination=20.7310017,-103.4520014',
}];

