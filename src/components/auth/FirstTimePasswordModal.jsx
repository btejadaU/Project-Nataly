import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldAlert, CheckCircle2, Eye, EyeOff, LoaderCircle, LogOut } from 'lucide-react';
import Swal from '../../utils/swal';
import { useAuth } from '../../context/AuthContext';
import {
  checkBiometricStatus,
  saveBiometricCredentials,
  verifyAndSaveBiometricCredentials,
  shouldOfferBiometricEnrollment,
  setDeclinedBiometricPrompt,
  clearPendingBiometricCredentials
} from '../../services/biometricAuth';

export default function FirstTimePasswordModal() {
  const { profile, completePasswordChange, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Descartar cualquier credencial temporal encolada en el primer login provisional
  useEffect(() => {
    clearPendingBiometricCredentials();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (newPassword.length < 6) {
      setErrorMessage('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Las contraseñas no coinciden. Por favor verifica.');
      return;
    }

    // Evitar que coloquen nuevamente su número de cédula como contraseña
    const docNumber = profile?.document_number?.trim();
    if (docNumber && newPassword.trim() === docNumber) {
      setErrorMessage('Por seguridad, la nueva contraseña no puede ser igual a tu número de documento.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await completePasswordChange(newPassword);
      if (result?.error) {
        setErrorMessage(result.error.message || 'No se pudo actualizar la contraseña.');
        setIsSubmitting(false);
        return;
      }

      // Guardar identificador y rol para que al redirigir al login esté preseleccionado
      const userIdentifier = profile?.document_number || profile?.email || '';
      if (userIdentifier) {
        try {
          localStorage.setItem('nataly_saved_identifier', userIdentifier);
        } catch {
          // ignorar si el almacenamiento local está restringido
        }
      }
      if (profile?.role) {
        try {
          localStorage.setItem('nataly_selected_role', profile.role);
        } catch {
          // ignorar
        }
      }
      try {
        sessionStorage.setItem('nataly_password_updated_notice', 'true');
      } catch {
        // ignorar
      }

      // Consultar disponibilidad biométrica para vincular con la nueva contraseña definitiva
      const bioStatus = await checkBiometricStatus();
      if (bioStatus.hasCredentials && userIdentifier && profile?.role) {
        await saveBiometricCredentials({
          role: profile.role,
          identifier: userIdentifier,
          password: newPassword
        });
      }

      if (shouldOfferBiometricEnrollment(bioStatus) && userIdentifier && profile?.role) {
        const askBio = await Swal.fire({
          title: '¡Contraseña actualizada!',
          text: '¿Deseas activar el ingreso con huella dactilar para entrar automáticamente en tus próximos inicios de sesión?',
          icon: 'success',
          showCancelButton: true,
          confirmButtonText: 'Activar huella',
          cancelButtonText: 'Ahora no',
          allowOutsideClick: false,
          allowEscapeKey: false
        });

        if (askBio.isConfirmed) {
          const bioResult = await verifyAndSaveBiometricCredentials(
            {
              role: profile.role,
              identifier: userIdentifier,
              password: newPassword
            },
            {
              title: 'Confirmar tu huella',
              subtitle: 'Verifica tu huella para activar el ingreso biométrico'
            }
          );

          if (bioResult.activated) {
            await Swal.fire({
              title: '¡Huella dactilar activada!',
              text: 'Tu contraseña se actualizó y tu huella quedó vinculada para próximos ingresos.',
              icon: 'success',
              confirmButtonText: 'Ir al inicio de sesión',
              timer: 3000,
              timerProgressBar: true,
              allowOutsideClick: false,
              allowEscapeKey: false
            });
          } else {
            await Swal.fire({
              title: 'Contraseña actualizada',
              text: bioResult.cancelled
                ? 'No se completó la verificación de huella. El ingreso biométrico no fue activado; inicia sesión con tu nueva contraseña.'
                : 'La huella no coincidió con el propietario del dispositivo, así que el ingreso biométrico no fue activado. Inicia sesión con tu nueva contraseña.',
              icon: 'info',
              confirmButtonText: 'Ir al inicio de sesión',
              allowOutsideClick: false,
              allowEscapeKey: false
            });
          }
        } else if (askBio.dismiss === Swal.DismissReason.cancel) {
          setDeclinedBiometricPrompt(true);
        }
      } else {
        // Mostrar mensaje de aprobado con SweetAlert2
        await Swal.fire({
          title: '¡Contraseña actualizada!',
          text: 'Tu contraseña personal ha sido establecida correctamente. Por favor, inicia sesión con tu nueva contraseña.',
          icon: 'success',
          confirmButtonText: 'Ir al inicio de sesión',
          timer: 3500,
          timerProgressBar: true,
          allowOutsideClick: false,
          allowEscapeKey: false
        });
      }

      // Redirigir al panel de login cerrando la sesión actual
      await signOut();
    } catch (err) {
      setErrorMessage(err.message || 'Ocurrió un error inesperado al actualizar.');
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--color-canvas)] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
      <div className="w-full max-w-sm sm:max-w-md bg-white rounded-3xl shadow-xl shadow-purple-900/5 border border-purple-100/90 p-6 sm:p-8 relative overflow-hidden">
        
        {/* Adorno superior de color */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-fuchsia-600" />

        {/* Encabezado */}
        <div className="text-center mb-6 pt-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mb-3 shadow-inner">
            <KeyRound className="w-7 h-7" />
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Actualización requerida
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1.5 font-medium leading-relaxed">
            Hola, <strong className="text-slate-800">{profile?.full_name || 'Usuario'}</strong>. Al ser tu primer ingreso con tu documento de identidad, debes crear una contraseña segura para tu cuenta.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700 animate-in fade-in">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Nueva Contraseña
            </label>
            <div className="relative">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl border border-slate-200 py-3 pl-3.5 pr-10 text-sm outline-none transition focus:border-purple-500 focus:ring-4 focus:ring-purple-100 bg-slate-50/50 focus:bg-white"
                minLength={6}
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Confirmar Nueva Contraseña
            </label>
            <input
              required
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la contraseña"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-purple-500 focus:ring-4 focus:ring-purple-100 bg-slate-50/50 focus:bg-white"
              minLength={6}
            />
          </div>

          <div className="pt-2 space-y-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-[0.99] py-3.5 px-4 text-sm font-bold text-white shadow-md shadow-purple-600/20 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="w-4 h-4 animate-spin" />
                  Guardando contraseña...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Actualizar y continuar
                </>
              )}
            </button>

            <button
              type="button"
              onClick={signOut}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold text-slate-500 hover:text-rose-600 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión por ahora
            </button>
          </div>
        </form>

      </div>
    </main>
  );
}
