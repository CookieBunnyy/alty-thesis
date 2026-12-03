import React, { useState } from 'react';
import { X, ChevronLeft, ChevronRight, Building } from 'lucide-react';

interface GalleryProps {
  items: { src: string; type: 'image' | 'video' }[];
  title: string;
  /** Shows a close button over the photo; leave out when the dialog has its own. */
  onClose?: () => void;
}

/** Photos and videos with arrows and thumbnails. On phones a fixed-height strip
 *  at the top; from md up it fills the left side of the dialog. */
export const PropertyImageGallery: React.FC<GalleryProps> = ({ items, title, onClose }) => {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  const handleNextPhoto = () => {
    if (items.length > 0) {
      setActivePhotoIndex((prev) => (prev + 1) % items.length);
    }
  };

  const handlePrevPhoto = () => {
    if (items.length > 0) {
      setActivePhotoIndex((prev) => (prev - 1 + items.length) % items.length);
    }
  };

  return (
    <div className="flex shrink-0 flex-col bg-ab-card-2 md:min-h-0 md:min-w-0 md:flex-1 md:bg-black">
      <div className="relative h-60 sm:h-72 md:h-auto md:min-h-0 md:flex-1 flex items-center justify-center shrink-0 overflow-hidden">
        {items.length > 0 ? (
          <>
            {items[activePhotoIndex].type === 'video' ? (
              <video
                key={items[activePhotoIndex].src}
                src={items[activePhotoIndex].src}
                aria-label={`${title} property video ${activePhotoIndex + 1}`}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-contain transition-all duration-300"
              />
            ) : (
              <img
                src={items[activePhotoIndex].src}
                alt={`${title} photo ${activePhotoIndex + 1}`}
                className="w-full h-full object-cover md:object-contain transition-all duration-300"
              />
            )}

            {items.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous item"
                  onClick={handlePrevPhoto}
                  className="absolute left-3 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white p-2 rounded-full backdrop-blur-md transition shadow-md"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next item"
                  onClick={handleNextPhoto}
                  className="absolute right-3 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white p-2 rounded-full backdrop-blur-md transition shadow-md"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>

                <span className="absolute bottom-3 right-3 bg-black/75 text-white text-xs font-semibold px-2.5 py-1 rounded-full backdrop-blur-md">
                  {activePhotoIndex + 1} / {items.length}
                </span>
              </>
            )}
          </>
        ) : (
          <div className="text-ab-faint flex flex-col items-center">
            <Building className="h-12 w-12 mb-1 opacity-50" />
            <span className="text-xs">No media preview available</span>
          </div>
        )}

        {onClose && (
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 text-white p-1.5 rounded-full backdrop-blur-md transition z-10"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {items.length > 1 && (
        <div className="bg-ab-card-2 px-3 py-2.5 border-b border-ab-border shrink-0 md:border-0 md:bg-black">
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar scroll-smooth md:justify-center">
            {items.map((item, idx) => (
              <button
                key={item.src}
                type="button"
                aria-label={`Show ${item.type === 'video' ? 'video' : 'photo'} ${idx + 1}`}
                aria-pressed={activePhotoIndex === idx}
                onClick={() => setActivePhotoIndex(idx)}
                className={`relative h-14 w-20 shrink-0 rounded-xl overflow-hidden border-2 transition-all ${
                  activePhotoIndex === idx
                    ? 'border-ab-accent ring-2 ring-ab-accent/30 scale-100 shadow-sm'
                    : 'border-transparent opacity-60 hover:opacity-100'
                }`}
              >
                {item.type === 'video' ? (
                  <video src={item.src} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                ) : (
                  <img src={item.src} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};